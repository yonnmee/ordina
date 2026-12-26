import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { requireProfile } from "@/lib/fiscal/profile";
import { decideReceived, sendDecision } from "@/lib/fiscal/receivedService";
import { handleError, HttpError, readJson } from "@/lib/http";
import { isUuid } from "@/lib/queries";

/**
 * Aprobación o rechazo comercial (ACECF). Cuerpo: { approve: true, purchase_type, payment_form, payment_date?, … } o
 * { approve: false, rejection_reason }. { resend: true } vuelve a enviar a la DGII una decisión ya tomada.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Comprobante no encontrado.");
    const body = await readJson(request);
    const profile = await requireProfile(await getDb(), session.businessId);
    if (body.resend !== true && typeof body.approve !== "boolean") throw new HttpError(400, "Elige aprobar o rechazar.");
    return Response.json({ received: body.resend === true ? await sendDecision(profile, id) : await decideReceived(profile, id, body) });
  } catch (error) {
    return handleError(error, "POST /api/fiscal/received/[id]/approval");
  }
}
