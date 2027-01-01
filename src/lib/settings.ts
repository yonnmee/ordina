import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import type { Queryable } from "./db";
import type { DgiiStepKey } from "./fiscal/onboarding";
import { HttpError } from "./http";
import { CHANNELS, type Channel } from "./labels";
import { schemaFeatures } from "./schema";

/** Ajustes de UN negocio, guardados en business_settings (clave y valor por business_id). */
export type AppSettings = {
  /** Correo del admin para alertas de cierre. */
  admin_email: string | null;
  /** Canales de venta activos (siempre incluye "counter"). */
  active_channels: Channel[];
  /** Texto al pie de los reportes impresos y recibos (por ejemplo, gracias o políticas). */
  receipt_footer: string | null;
  /** Utilidades con el costo de cada producto. Si es false (como empieza todo negocio) son ventas menos gastos. */
  product_costs: boolean;
};

export const SETTING_KEYS = ["admin_email", "active_channels", "receipt_footer", "product_costs"] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

/** El correo de alertas que ya se confirmó con un código. Aparte de AppSettings: la pantalla no lo necesita. */
const CONFIRMED_KEY = "admin_email_confirmed";

/** ¿Es el correo, ya confirmado, del dueño o de un administrador de ESTE negocio? */
export async function isManagerEmail(db: Queryable, businessId: string, email: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT u.email FROM business_members m INNER JOIN users u ON u.id = m.user_id
      WHERE m.business_id = ? AND m.role IN ('OWNER', 'ADMIN') AND u.email_verified_at IS NOT NULL`,
    [businessId],
  );
  // Se compara aquí, letra por letra: la base no distingue "josé@…" de "jose@…".
  return rows.some((r) => String(r.email).toLowerCase() === email);
}

export async function saveAlertEmail(db: Queryable, businessId: string, email: string | null): Promise<void> {
  await saveSetting(db, businessId, "admin_email", email);
  await saveSetting(db, businessId, CONFIRMED_KEY, email);
}

/**
 * A quién se le manda la alerta de cierre, o null si está apagada. Un correo guardado antes de que se pidiera el código
 * no se usa: la alerta le llega al dueño hasta que alguien lo confirme en AJUSTES.
 */
export async function alertRecipient(db: Queryable, businessId: string): Promise<{ email: string; confirmed: boolean } | null> {
  const { admin_email: email } = await getSettings(db, businessId);
  if (!email) return null;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT u.email AS owner, (SELECT s.setting_value FROM business_settings s WHERE s.business_id = b.id AND s.setting_key = ?) AS confirmed
       FROM businesses b INNER JOIN users u ON u.id = b.owner_user_id WHERE b.id = ?`,
    [CONFIRMED_KEY, businessId],
  );
  if (!rows[0]) return null;
  if (rows[0].confirmed === email || (await isManagerEmail(db, businessId, email))) return { email, confirmed: true };
  return { email: String(rows[0].owner), confirmed: false };
}

/** Canales que el dueño puede activar a mano. "app" se activa solo al generar la llave de pedidos web. */
export const SELECTABLE_CHANNELS: readonly Channel[] = ["counter", "whatsapp"];

export function parseChannels(raw: string | null | undefined): Channel[] {
  const list = (raw ?? "").split(",").map((c) => c.trim()).filter((c): c is Channel => (CHANNELS as readonly string[]).includes(c));
  return list.includes("counter") ? [...new Set(list)] : ["counter", ...new Set(list)];
}

export async function getSettings(db: Queryable, businessId: string): Promise<AppSettings> {
  const out: AppSettings = { admin_email: null, active_channels: ["counter"], receipt_footer: null, product_costs: false };
  if (!schemaFeatures().appSettings) return out;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT setting_key, setting_value FROM business_settings WHERE business_id = ? AND setting_key IN (?)`,
    [businessId, SETTING_KEYS as unknown as string[]],
  );
  for (const r of rows) {
    const value = r.setting_value ? String(r.setting_value) : null;
    if (r.setting_key === "admin_email") out.admin_email = value;
    else if (r.setting_key === "receipt_footer") out.receipt_footer = value;
    else if (r.setting_key === "product_costs") out.product_costs = value === "1";
    else if (r.setting_key === "active_channels") out.active_channels = parseChannels(value);
  }
  return out;
}

export async function saveSetting(db: Queryable, businessId: string, key: SettingKey | DgiiStepKey | typeof CONFIRMED_KEY, value: string | null): Promise<void> {
  if (!schemaFeatures().appSettings) {
    throw new HttpError(409, "Falta la tabla de ajustes (business_settings). Corre db/migrations/009_multitenant.sql.");
  }
  await db.query(
    `INSERT INTO business_settings (business_id, setting_key, setting_value) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
    [businessId, key, value],
  );
}

export function isEmail(value: string): boolean {
  return /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]{2,}$/.test(value);
}
