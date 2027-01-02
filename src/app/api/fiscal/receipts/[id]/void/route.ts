import { recordAudit } from "@/lib/audit";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { afterIssue } from "@/lib/fiscal/contingency";
import { voidReceipt } from "@/lib/fiscal/ncfService";
import { requireProfile } from "@/lib/fiscal/profile";
import { getReceipt } from "@/lib/fiscal/receipts";
import { isVoidCode } from "@/lib/fiscal/types";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isUuid } from "@/lib/queries";

/** Anula un comprobante que no viene de una venta de caja. Cuerpo: { void_code, void_reason } */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Comprobante no encontrado.");
    const body = await readJson(request);
    const { void_code: code } = body;
    if (!isVoidCode(code)) throw new HttpError(400, "Elige el motivo de la anulación.");
    const reason = text(body.void_reason, "el motivo de la anulación", { max: 255 })!;
    const result = await withTransaction(async (conn) => {
      const profile = await requireProfile(conn, session.businessId);
      if ((await getReceipt(conn, session.businessId, id)).sale_id) {
        throw new HttpError(409, "Este comprobante es de una venta: anula la venta en Venta o, si el turno ya cerró, haz una nota de crédito.");
      }
      return voidReceipt(conn, profile, id, { code, reason, created_by: session.userId });
    });
    afterIssue(session.businessId, [result.note ?? result.receipt]);
    await recordAudit(session, "fiscal.receipt_void", { entity: "fiscal_receipt", id, detail: `Motivo: ${reason}` });
    return Response.json({ action: result.action, note_ncf: result.note?.ncf ?? null });
  } catch (error) {
    return handleError(error, "POST /api/fiscal/receipts/[id]/void");
  }
}
