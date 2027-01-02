import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { clearAttempts, countAttempt } from "./attempts";
import { getDb, isDuplicateKey, type Queryable } from "./db";
import { HttpError } from "./http";
import { DUMMY_HASH, NO_PASSWORD, verifyPassword } from "./password";
import { scopedId, slugify } from "./catalog";
import { schemaFeatures } from "./schema";
import type { Role } from "./session-token";

/** Datos públicos del negocio de la sesión. Todo lo que antes estaba escrito a mano sale de aquí. */
export type Business = {
  id: string;
  name: string;
  slug: string;
  currency_symbol: string;
  phone: string | null;
  address: string | null;
  is_active: boolean;
};

export const DEFAULT_CURRENCY = "RD$";

/** Categorías de gastos con las que arranca un negocio nuevo (se pueden renombrar o desactivar en AJUSTES). */
const STARTER_EXPENSE_CATEGORIES = ["Insumos", "Servicios", "Transporte", "Otros"];

function toBusiness(r: RowDataPacket): Business {
  return {
    id: String(r.id),
    name: r.name,
    slug: r.slug,
    currency_symbol: r.currency_symbol || DEFAULT_CURRENCY,
    phone: r.phone ?? null,
    address: r.address ?? null,
    is_active: !!r.is_active,
  };
}

export async function getBusiness(db: Queryable, businessId: string): Promise<Business | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, name, slug, currency_symbol, phone, address, is_active FROM businesses WHERE id = ? LIMIT 1`,
    [businessId],
  );
  return rows[0] ? toBusiness(rows[0]) : null;
}

export async function requireBusiness(db: Queryable, businessId: string): Promise<Business> {
  const business = await getBusiness(db, businessId);
  if (!business || !business.is_active) throw new HttpError(403, "Este negocio no está activo.");
  return business;
}

export async function updateBusiness(
  db: Queryable,
  businessId: string,
  data: { name: string; phone: string | null; address: string | null; currency_symbol: string },
): Promise<void> {
  await db.query(`UPDATE businesses SET name = ?, phone = ?, address = ?, currency_symbol = ? WHERE id = ?`, [
    data.name,
    data.phone,
    data.address,
    data.currency_symbol,
    businessId,
  ]);
}

export type NewAccount = { fullName: string; businessName: string; email: string; currencySymbol: string; passwordHash: string | null; googleSub?: string | null };

/**
 * Registro: usuario + negocio + membresía OWNER + categorías de gastos de arranque. Se llama dentro de UNA transacción
 * (withTransaction): si algo falla, no queda nada a medias. El correo ya tiene que estar confirmado.
 */
export async function createAccount(conn: Queryable, input: NewAccount): Promise<string> {
  const userId = crypto.randomUUID();
  const businessId = crypto.randomUUID();
  const baseSlug = slugify(input.businessName).slice(0, 50);
  try {
    await conn.query(`INSERT INTO users (id, full_name, email, password_hash, google_sub, email_verified_at) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP())`, [
      userId,
      input.fullName,
      input.email,
      input.passwordHash ?? NO_PASSWORD,
      input.googleSub ?? null,
    ]);
  } catch (error) {
    if (isDuplicateKey(error, "uq_users_email")) throw new HttpError(409, "Ya existe una cuenta con ese correo. Inicia sesión.");
    if (isDuplicateKey(error, "uq_users_google_sub")) throw new HttpError(409, "Esa cuenta de Google ya tiene un negocio. Entra con «Continuar con Google».");
    throw error;
  }
  let slug = baseSlug;
  for (let attempt = 0; ; attempt++) {
    const [taken] = await conn.query<RowDataPacket[]>(`SELECT 1 FROM businesses WHERE slug = ? LIMIT 1`, [slug]);
    if (taken.length === 0) break;
    if (attempt >= 5) throw new HttpError(409, "No se pudo crear el negocio. Intenta con otro nombre.");
    slug = `${baseSlug}-${crypto.randomUUID().slice(0, 4)}`;
  }
  await conn.query(
    `INSERT INTO businesses (id, owner_user_id, name, slug, currency_symbol) VALUES (?, ?, ?, ?, ?)`,
    [businessId, userId, input.businessName, slug, input.currencySymbol],
  );
  await conn.query(`INSERT INTO business_members (id, business_id, user_id, role) VALUES (?, ?, ?, 'OWNER')`, [
    crypto.randomUUID(),
    businessId,
    userId,
  ]);
  for (const name of STARTER_EXPENSE_CATEGORIES) {
    await conn.query(`INSERT INTO expense_categories (id, business_id, name) VALUES (?, ?, ?)`, [
      scopedId(name, businessId),
      businessId,
      name,
    ]);
  }
  if (schemaFeatures().recipes) await conn.query(`UPDATE expense_categories SET is_supply = TRUE WHERE business_id = ? AND name = 'Insumos'`, [businessId]);
  return userId;
}

/**
 * Comprueba correo + contraseña y devuelve el usuario. El mensaje de error es el mismo si el correo no existe
 * o la contraseña no coincide. `ip` es solo para el límite de intentos (attempts.ts).
 */
export async function authenticate(email: string, password: string, ip: string | null): Promise<string> {
  const db = await getDb();
  const [users] = await db.query<RowDataPacket[]>(`SELECT id, email, password_hash FROM users WHERE email = ? LIMIT 1`, [email]);
  const user = users[0];
  // Por el correo guardado: la base compara sin acentos, y "josé@…" no puede dar intentos aparte de "jose@…".
  const attempt = await countAttempt(db, "login", user ? String(user.email) : email, ip);
  // Sin cuenta o sin contraseña se compara con el hash de relleno, para tardar lo mismo.
  const hash = user && user.password_hash !== NO_PASSWORD ? String(user.password_hash) : null;
  const ok = await verifyPassword(password, hash ?? DUMMY_HASH);
  if (!user || !hash || !ok) throw new HttpError(401, "Correo o contraseña incorrectos.");
  await attempt.succeeded();
  return String(user.id);
}

/** Datos para abrir la sesión: el negocio con el que se entra es el primero donde es dueño o, si no, donde es miembro. */
export async function sessionFor(userId: string): Promise<{ businessId: string; role: Role; sessionVersion: number; email: string }> {
  const [members] = await (await getDb()).query<RowDataPacket[]>(
    `SELECT m.business_id, m.role, u.session_version, u.email
       FROM business_members m INNER JOIN businesses b ON b.id = m.business_id INNER JOIN users u ON u.id = m.user_id
      WHERE m.user_id = ? AND b.is_active = TRUE
      ORDER BY m.role = 'OWNER' DESC, m.created_at LIMIT 1`,
    [userId],
  );
  const member = members[0];
  if (!member) throw new HttpError(403, "Tu cuenta no tiene ningún negocio activo.");
  return { businessId: String(member.business_id), role: member.role as Role, sessionVersion: Number(member.session_version), email: String(member.email) };
}

/** El correo tal como está guardado. Los códigos salen a este, no al que se escribió: la base no distingue acentos. */
export async function accountEmail(userId: string): Promise<string> {
  const [rows] = await (await getDb()).query<RowDataPacket[]>(`SELECT email FROM users WHERE id = ? LIMIT 1`, [userId]);
  if (!rows[0]) throw new HttpError(410, "Esta cuenta ya no existe.");
  return String(rows[0].email);
}

/** Nombre de la persona, para saludarla en Inicio. null si la cuenta ya no existe. */
export async function accountName(db: Queryable, userId: string): Promise<string | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT full_name FROM users WHERE id = ? LIMIT 1`, [userId]);
  return rows[0] ? String(rows[0].full_name) : null;
}

/** El rol de la persona en ese negocio y su versión de sesión, ahora mismo. null si ya no está o el negocio no está activo. */
export async function activeMembership(userId: string, businessId: string, deviceId: string | null): Promise<{ role: Role; sessionVersion: number } | null> {
  const [rows] = await (await getDb()).query<RowDataPacket[]>(
    `SELECT m.role, u.session_version, d.id AS device_id, d.revoked_at AS device_revoked
       FROM business_members m INNER JOIN businesses b ON b.id = m.business_id INNER JOIN users u ON u.id = m.user_id
       LEFT JOIN auth_devices d ON d.id = ? AND d.user_id = m.user_id
      WHERE m.business_id = ? AND m.user_id = ? AND b.is_active = TRUE LIMIT 1`,
    [deviceId, businessId, userId],
  );
  // Si la sesión trae un dispositivo, tiene que existir y no estar cerrado.
  if (rows[0] && deviceId && (!rows[0].device_id || rows[0].device_revoked)) return null;
  return rows[0] ? { role: rows[0].role as Role, sessionVersion: Number(rows[0].session_version) } : null;
}

/** Cierra la sesión del usuario en todos sus equipos y olvida sus dispositivos: al volver a entrar se pide el código. */
export async function closeAllSessions(userId: string): Promise<void> {
  const db = await getDb();
  await db.query(`UPDATE users SET session_version = session_version + 1 WHERE id = ?`, [userId]);
  await db.query(`UPDATE auth_devices SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL`, [userId]);
}

/**
 * Contraseña nueva después de confirmar el correo con un código. Sube session_version: las sesiones abiertas dejan de
 * servir, y los demás códigos pendientes (de recuperación y de entrada) también. Devuelve el usuario.
 */
export async function changePassword(conn: Queryable, email: string, passwordHash: string): Promise<string> {
  const [users] = await conn.query<RowDataPacket[]>(`SELECT id, email FROM users WHERE email = ? LIMIT 1 FOR UPDATE`, [email]);
  if (!users[0]) throw new HttpError(410, "Esta cuenta ya no existe.");
  const userId = String(users[0].id);
  await conn.query(
    `UPDATE users SET password_hash = ?, session_version = session_version + 1, email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP())
      WHERE id = ?`,
    [passwordHash, userId],
  );
  // Los dispositivos de confianza también: quien tuviera la contraseña vieja no sigue entrando sin código.
  await conn.query(`UPDATE auth_devices SET revoked_at = UTC_TIMESTAMP() WHERE user_id = ? AND revoked_at IS NULL`, [userId]);
  await conn.query(`UPDATE email_codes SET used_at = UTC_TIMESTAMP() WHERE email = ? AND purpose IN ('reset', 'login') AND used_at IS NULL`, [email]);
  await clearAttempts(conn, "login", String(users[0].email));
  return userId;
}

/**
 * ¿La contraseña es la de un OWNER o ADMIN de ESTE negocio? Se usa para autorizar descuentos grandes.
 * Compara contra todos los administradores del negocio y nunca de otro.
 */
export async function isManagerPassword(db: Queryable, businessId: string, password: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT u.password_hash FROM business_members m INNER JOIN users u ON u.id = m.user_id
      WHERE m.business_id = ? AND m.role IN ('OWNER', 'ADMIN')`,
    [businessId],
  );
  let match = false;
  for (const r of rows) {
    if (await verifyPassword(password, String(r.password_hash))) match = true;
  }
  return match;
}

/** ¿Algún OWNER o ADMIN del negocio tiene contraseña? Quien se registró con Google puede no tenerla todavía. */
export async function hasManagerPassword(db: Queryable, businessId: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT 1 FROM business_members m INNER JOIN users u ON u.id = m.user_id
      WHERE m.business_id = ? AND m.role IN ('OWNER', 'ADMIN') AND u.password_hash <> ? LIMIT 1`,
    [businessId, NO_PASSWORD],
  );
  return rows.length > 0;
}
