import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { getDb, withTransaction } from "@/lib/db";
import { checkCode, redeemCode } from "@/lib/email-codes";
import { handleError, HttpError, readJson } from "@/lib/http";
import { getSettings, saveAlertEmail } from "@/lib/settings";

/** Confirma el correo de alertas que se pidió en PUT /api/settings y lo guarda. Cuerpo: { verification_id, code }. */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const body = await readJson(request);
    const { id, email, alert } = await checkCode("alert", body.verification_id, body.code);
    if (alert?.businessId !== session.businessId) throw new HttpError(410, "El código venció o ya no sirve. Pide uno nuevo.");
    await withTransaction(async (conn) => {
      await redeemCode(conn, id);
      await saveAlertEmail(conn, session.businessId, email);
    });
    await recordAudit(session, "alert_email.confirm", { entity: "settings", detail: email });
    return Response.json({ settings: await getSettings(await getDb(), session.businessId) });
  } catch (error) {
    return handleError(error, "POST /api/settings/alert-email");
  }
}
