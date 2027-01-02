import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { voidDeposit } from "@/lib/deposits";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isPaid, lockOrder } from "@/lib/order-payment";
import { getOpenShift, isUuid } from "@/lib/queries";

/** Anula un abono anotado por error (nunca DELETE). Cuerpo: { void_reason }. No se puede si su turno ya cerró o el pedido ya se pagó. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string; depositId: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { businessId } = session;
    const { id, depositId } = await ctx.params;
    if (!isUuid(id) || !isUuid(depositId)) throw new HttpError(404, "Abono no encontrado.");
    const reason = text((await readJson(request)).void_reason, "el motivo de la anulación", { max: 1000 })!;
    await withTransaction(async (conn) => {
      // Bloquea el turno abierto para que no se cierre mientras se anula.
      await getOpenShift(conn, businessId, { forUpdate: true });
      const order = await lockOrder(conn, businessId, id);
      if (isPaid(order)) throw new HttpError(409, "Este pedido ya está pagado: anula primero su venta en Venta.");
      await voidDeposit(conn, businessId, id, depositId, reason);
    });
    await recordAudit(session, "deposit.void", { entity: "deposit", id: depositId, detail: `Motivo: ${reason}` });
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "POST /api/orders/[id]/deposits/[depositId]/void");
  }
}
