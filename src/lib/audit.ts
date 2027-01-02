import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { getBusiness } from "./accounts";
import type { BusinessSession } from "./auth";
import { getDb, type Queryable } from "./db";
import { AUDIT_LABELS, type AuditAction } from "./audit-labels";
import { logServerError } from "./http";
import { formatRD } from "./money";

/**
 * Historial de quién hizo qué, por negocio. Solo se agrega: ninguna ruta edita ni borra filas. Guarda el nombre y el rol de
 * quien actuó tal como eran en ese momento, aunque después cambien. No guarda contraseñas, códigos, claves ni la IP.
 * Anotar nunca lanza un error: lo que se hizo ya quedó hecho, y si falla solo se escribe en los logs.
 */
export async function recordAudit(
  actor: Pick<BusinessSession, "businessId" | "userId" | "role">,
  action: AuditAction,
  target: { entity?: string; id?: string | null; detail?: string | null } = {},
  db?: Queryable,
): Promise<void> {
  try {
    await (db ?? (await getDb())).query(
      `INSERT INTO audit_log (id, business_id, user_id, actor_name, actor_role, action, entity, entity_id, detail)
       SELECT ?, ?, u.id, LEFT(u.full_name, 120), ?, ?, ?, ?, ? FROM users u WHERE u.id = ?`,
      [
        crypto.randomUUID(),
        actor.businessId,
        actor.role,
        action,
        target.entity?.slice(0, 30) ?? null,
        target.id?.slice(0, 80) ?? null,
        target.detail ? target.detail.replace(/\s+/g, " ").trim().slice(0, 300) : null,
        actor.userId,
      ],
    );
  } catch (error) {
    logServerError(`historial (${action})`, error);
  }
}

/** Un monto con el símbolo de moneda del negocio, para el detalle. */
export async function auditMoney(businessId: string, cents: number): Promise<string> {
  try {
    const business = await getBusiness(await getDb(), businessId);
    return formatRD(cents, business?.currency_symbol);
  } catch {
    return formatRD(cents);
  }
}

export type AuditEntry = { id: string; at: string; actor: string; role: string; action: string; label: string; detail: string | null };

export async function listAudit(db: Queryable, businessId: string, { limit, offset }: { limit: number; offset: number }): Promise<AuditEntry[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%sZ') AS at, actor_name, actor_role, action, detail
       FROM audit_log WHERE business_id = ? ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [businessId, limit, offset],
  );
  return rows.map((r) => ({
    id: String(r.id),
    at: String(r.at),
    actor: String(r.actor_name),
    role: String(r.actor_role),
    action: String(r.action),
    label: AUDIT_LABELS[r.action as AuditAction] ?? String(r.action),
    detail: r.detail ? String(r.detail) : null,
  }));
}
