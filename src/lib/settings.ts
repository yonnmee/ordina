import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import type { Queryable } from "./db";
import { HttpError } from "./http";
import { schemaFeatures } from "./schema";

/** Ajustes generales guardados en app_settings (migración 004). */
export type AppSettings = { admin_email: string | null };

const KEYS = ["admin_email"] as const;

export async function getSettings(db: Queryable): Promise<AppSettings> {
  const out: AppSettings = { admin_email: null };
  if (!schemaFeatures().appSettings) return out;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT setting_key, setting_value FROM app_settings WHERE setting_key IN (?)`,
    [KEYS as unknown as string[]],
  );
  for (const r of rows) {
    if (r.setting_key === "admin_email") out.admin_email = r.setting_value ? String(r.setting_value) : null;
  }
  return out;
}

export async function saveSetting(db: Queryable, key: (typeof KEYS)[number], value: string | null): Promise<void> {
  if (!schemaFeatures().appSettings) {
    throw new HttpError(409, "Falta la tabla de ajustes. Corre db/migrations/004_ajustes_alertas.sql en la base de datos.");
  }
  await db.query(
    `INSERT INTO app_settings (setting_key, setting_value) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
    [key, value],
  );
}

export function isEmail(value: string): boolean {
  return /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]{2,}$/.test(value);
}
