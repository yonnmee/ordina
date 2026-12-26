import { after } from "next/server";
import type { RowDataPacket } from "mysql2/promise";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { syncBusiness } from "@/lib/fiscal/contingency";
import { endContingency, requireProfile, startContingency } from "@/lib/fiscal/profile";
import { handleError, HttpError, logServerError, readJson, text } from "@/lib/http";

/** Estado de la contingencia, la cola y los números electrónicos anulados. */
export async function GET(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const db = await getDb();
    const profile = await requireProfile(db, session.businessId);
    const [queue] = await db.query<RowDataPacket[]>(
      `SELECT q.id, q.receipt_id, q.action, q.status, q.attempts, q.next_attempt_at, q.last_error, q.created_at, q.completed_at,
              r.ncf, r.total_cents, n.ncf AS result_ncf, n.dgii_status AS result_status
         FROM contingencia_queue q INNER JOIN fiscal_receipts r ON r.id = q.receipt_id LEFT JOIN fiscal_receipts n ON n.id = q.result_receipt_id
        WHERE q.business_id = ? ORDER BY q.status IN ('PENDING', 'PROCESSING') DESC, q.created_at DESC LIMIT 100`,
      [session.businessId],
    );
    const [voids] = await db.query<RowDataPacket[]>(
      `SELECT id, series, doc_type, number_from, number_to, void_code, voided_on, dgii_status, dgii_message FROM ncf_range_voids
        WHERE business_id = ? ORDER BY created_at DESC LIMIT 50`,
      [session.businessId],
    );
    return Response.json({
      contingency: profile.contingency_source ? { source: profile.contingency_source, since: profile.contingency_since, reason: profile.contingency_reason } : null,
      queue,
      range_voids: voids,
    });
  } catch (error) {
    return handleError(error, "GET /api/fiscal/contingency");
  }
}

/** Activa o termina la contingencia a mano. Cuerpo: { active, reason? } */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const body = await readJson(request);
    const db = await getDb();
    const profile = await requireProfile(db, session.businessId);
    if (body.active === true) {
      if (profile.fiscal_mode !== "ELECTRONIC") throw new HttpError(409, "La contingencia solo aplica en modo electrónico.");
      if (profile.contingency_source) await endContingency(db, session.businessId);
      await startContingency(db, session.businessId, "MANUAL", text(body.reason, "el motivo", { max: 255 })!);
    } else {
      await endContingency(db, session.businessId);
      after(() => syncBusiness(session.businessId, { force: true }).catch((error) => logServerError("fin de contingencia", error)));
    }
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "POST /api/fiscal/contingency");
  }
}
