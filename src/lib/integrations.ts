import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { RowDataPacket } from "mysql2/promise";
import { getDb, type Queryable } from "./db";
import { HttpError } from "./http";

/**
 * Pedidos web por negocio. Cada negocio tiene su propia llave:
 *   x-ordina-api-key:        identifica al negocio (se puede ver en AJUSTES).
 *   x-orders-webhook-secret: el secreto (se muestra UNA vez al generarlo; en la base solo queda su hash SHA-256).
 * El negocio de un pedido sale de la llave, nunca de los datos que manda el sitio.
 */
export const API_KEY_HEADER = "x-ordina-api-key";
export const WEB_ORDERS_SECRET_HEADER = "x-orders-webhook-secret";

export type Integration = { api_key: string; created_at: string; rotated_at: string | null };

const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest();

function iso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

export async function getIntegration(db: Queryable, businessId: string): Promise<Integration | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT api_key, created_at, rotated_at FROM business_integrations WHERE business_id = ? AND kind = 'web_orders' LIMIT 1`,
    [businessId],
  );
  const r = rows[0];
  return r ? { api_key: r.api_key, created_at: iso(r.created_at), rotated_at: r.rotated_at ? iso(r.rotated_at) : null } : null;
}

/** Crea o cambia la llave del negocio. El secreto solo se devuelve aquí; la llave anterior deja de servir. */
export async function rotateIntegration(db: Queryable, businessId: string): Promise<{ api_key: string; webhook_secret: string }> {
  const apiKey = `ordk_${randomBytes(18).toString("hex")}`;
  const secret = `ords_${randomBytes(24).toString("hex")}`;
  await db.query(
    `INSERT INTO business_integrations (id, business_id, kind, api_key, webhook_secret_hash)
     VALUES (?, ?, 'web_orders', ?, ?)
     ON DUPLICATE KEY UPDATE api_key = VALUES(api_key), webhook_secret_hash = VALUES(webhook_secret_hash), rotated_at = UTC_TIMESTAMP()`,
    [crypto.randomUUID(), businessId, apiKey, sha256(secret).toString("hex")],
  );
  return { api_key: apiKey, webhook_secret: secret };
}

/**
 * Devuelve el business_id dueño de la llave, o null si la llave no es válida.
 * Compatibilidad: sin x-ordina-api-key, el WEB_ORDERS_SECRET de antes sirve para el negocio de LEGACY_BUSINESS_SLUG
 * (así el sitio ya instalado sigue funcionando hasta que se cambie a su propia llave).
 */
export async function resolveWebhookBusiness(request: Request): Promise<string | null> {
  const secret = request.headers.get(WEB_ORDERS_SECRET_HEADER);
  if (!secret) return null;
  const db = await getDb();
  const apiKey = request.headers.get(API_KEY_HEADER);
  if (apiKey) {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT bi.business_id, bi.webhook_secret_hash FROM business_integrations bi
         INNER JOIN businesses b ON b.id = bi.business_id
        WHERE bi.api_key = ? AND bi.kind = 'web_orders' AND b.is_active = TRUE LIMIT 1`,
      [apiKey.slice(0, 60)],
    );
    const row = rows[0];
    if (!row) return null;
    const expected = Buffer.from(String(row.webhook_secret_hash), "hex");
    return expected.length === 32 && timingSafeEqual(sha256(secret), expected) ? String(row.business_id) : null;
  }
  const legacySecret = process.env.WEB_ORDERS_SECRET;
  const legacySlug = process.env.LEGACY_BUSINESS_SLUG?.trim();
  if (!legacySecret || legacySecret.length < 16 || !legacySlug) return null;
  if (!timingSafeEqual(sha256(secret), sha256(legacySecret))) return null;
  const [rows] = await db.query<RowDataPacket[]>(`SELECT id FROM businesses WHERE slug = ? AND is_active = TRUE LIMIT 1`, [legacySlug]);
  if (!rows[0]) throw new HttpError(503, "LEGACY_BUSINESS_SLUG no corresponde a ningún negocio.");
  return String(rows[0].id);
}
