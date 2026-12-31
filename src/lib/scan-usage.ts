import "server-only";
import type { ResultSetHeader } from "mysql2/promise";
import type { Queryable } from "./db";
import { HttpError } from "./http";
import { businessDateToday } from "./time";

/**
 * Tope diario de lecturas de documentos: cada una cuesta dinero en Google o Anthropic. Se cuenta antes de llamar al
 * servicio, y también si la lectura falla, porque se cobra igual. Vale para la computadora y para el QR del teléfono.
 * Se cambia con ORDINA_SCAN_DAILY_LIMIT (por negocio) y ORDINA_SCAN_TOTAL_DAILY_LIMIT (todos los negocios juntos).
 */
const DEFAULT_PER_BUSINESS = { google: 30, claude: 10 };
const DEFAULT_TOTAL = 500;
const EVERYONE = "*";

function setting(name: string, fallback: number): number {
  const value = (process.env[name] ?? "").trim();
  return /^\d{1,6}$/.test(value) ? Number(value) : fallback;
}

/** Suma 1 solo si todavía cabe, en una sola sentencia: dos lecturas a la vez no pasan el tope. */
async function take(db: Queryable, scope: string, day: string, limit: number): Promise<boolean> {
  await db.query(`INSERT IGNORE INTO scan_usage (scope, usage_date, used) VALUES (?, ?, 0)`, [scope, day]);
  const [res] = await db.query<ResultSetHeader>(`UPDATE scan_usage SET used = used + 1 WHERE scope = ? AND usage_date = ? AND used < ?`, [scope, day, limit]);
  return res.affectedRows === 1;
}

export async function reserveScan(db: Queryable, businessId: string, provider: "google" | "claude"): Promise<void> {
  const day = businessDateToday();
  const limit = setting("ORDINA_SCAN_DAILY_LIMIT", DEFAULT_PER_BUSINESS[provider]);
  if (!(await take(db, businessId, day, limit))) {
    throw new HttpError(429, `Llegaste al máximo de ${limit} lecturas de hoy. Escribe los datos a mano o vuelve a escanear mañana.`);
  }
  if (!(await take(db, EVERYONE, day, setting("ORDINA_SCAN_TOTAL_DAILY_LIMIT", DEFAULT_TOTAL)))) {
    await db.query(`UPDATE scan_usage SET used = used - 1 WHERE scope = ? AND usage_date = ? AND used > 0`, [businessId, day]);
    console.error("[ordina] Tope diario de lecturas de todos los negocios alcanzado (ORDINA_SCAN_TOTAL_DAILY_LIMIT).");
    throw new HttpError(429, "La lectura de documentos llegó a su máximo por hoy. Escribe los datos a mano o vuelve a escanear mañana.");
  }
}
