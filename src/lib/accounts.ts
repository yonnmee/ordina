import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { getDb, isDuplicateKey, withTransaction, type Queryable } from "./db";
import { HttpError } from "./http";
import { DUMMY_HASH, hashPassword, verifyPassword } from "./password";
import { scopedId, slugify } from "./catalog";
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

export type NewAccount = { fullName: string; businessName: string; email: string; password: string; currencySymbol: string };

/**
 * Registro: usuario + negocio + membresía OWNER + categorías de gastos de arranque, todo en UNA transacción.
 * Si algo falla, no queda nada a medias.
 */
export async function createAccount(input: NewAccount): Promise<{ userId: string; businessId: string; role: Role }> {
  const passwordHash = await hashPassword(input.password);
  const userId = crypto.randomUUID();
  const businessId = crypto.randomUUID();
  const baseSlug = slugify(input.businessName).slice(0, 50);
  await withTransaction(async (conn) => {
    try {
      await conn.query(`INSERT INTO users (id, full_name, email, password_hash) VALUES (?, ?, ?, ?)`, [
        userId,
        input.fullName,
        input.email,
        passwordHash,
      ]);
    } catch (error) {
      if (isDuplicateKey(error, "uq_users_email")) throw new HttpError(409, "Ya existe una cuenta con ese correo. Inicia sesión.");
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
  });
  return { userId, businessId, role: "OWNER" };
}

/**
 * Inicio de sesión: correo + contraseña. Devuelve el usuario y el negocio con el que se entra
 * (el primero donde es dueño, si no el primero donde es miembro). El mensaje de error es el mismo
 * si el correo no existe o la contraseña no coincide.
 */
export async function authenticate(email: string, password: string): Promise<{ userId: string; businessId: string; role: Role }> {
  const db = await getDb();
  const [users] = await db.query<RowDataPacket[]>(`SELECT id, password_hash FROM users WHERE email = ? LIMIT 1`, [email]);
  const user = users[0];
  const ok = await verifyPassword(password, user ? String(user.password_hash) : DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, "Correo o contraseña incorrectos.");
  const [members] = await db.query<RowDataPacket[]>(
    `SELECT m.business_id, m.role FROM business_members m INNER JOIN businesses b ON b.id = m.business_id
      WHERE m.user_id = ? AND b.is_active = TRUE
      ORDER BY m.role = 'OWNER' DESC, m.created_at LIMIT 1`,
    [user.id],
  );
  const member = members[0];
  if (!member) throw new HttpError(403, "Tu cuenta no tiene ningún negocio activo.");
  return { userId: String(user.id), businessId: String(member.business_id), role: member.role as Role };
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
