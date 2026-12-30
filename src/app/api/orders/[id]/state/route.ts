import { requireBusinessSession } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { readDepositMethod, refundDeposits } from "@/lib/deposits";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { ORDER_STATE_OPTIONS, ORDER_STATUSES, type OrderState, type OrderStatus } from "@/lib/labels";
import { lockOrder } from "@/lib/order-payment";
import { getOpenShift, isUuid } from "@/lib/queries";
import { schemaFeatures } from "@/lib/schema";

/**
 * Estado del pedido desde el menú de PEDIDOS: Pendiente, Entregado o Cancelado.
 * Cuerpo: { from, to: 'pending' | 'delivered' | 'cancelled', reason?, refund?: { method, transfer_bank? } }
 * - from es el estado que ve la pantalla: si otro equipo ya lo cambió, se rechaza (409).
 * - Entregar necesita turno abierto, pero no cobra: el cobro va aparte, en la columna Pago.
 * - Al cancelar, refund devuelve el abono: el dinero sale del turno abierto. Sin refund, el abono se queda en el negocio.
 * - Un pedido pagado con venta no se puede cancelar: primero se anula la venta en Venta.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Pedido no encontrado.");
    const body = await readJson(request);
    const from = body.from as OrderStatus;
    const to = body.to as OrderState;
    if (!ORDER_STATUSES.includes(from) || !ORDER_STATE_OPTIONS.includes(to)) throw new HttpError(400, "Estado no válido.");
    const reason = to === "cancelled" ? text(body.reason, "el motivo", { max: 500, required: false }) : null;

    const refund = to === "cancelled" && body.refund ? (body.refund as Record<string, unknown>) : null;
    const refundMethod = refund ? readDepositMethod(refund.method) : null;

    await withTransaction(async (conn) => {
      // Primero el turno, luego el pedido (igual que al cobrar); bloqueado, no se cierra a mitad de la entrega.
      const shift = refundMethod || to === "delivered" ? await getOpenShift(conn, businessId, { forUpdate: true }) : null;
      if (refundMethod && !shift) throw new HttpError(409, "No hay turno abierto para devolver el abono. Abre uno en Flujo de caja.");
      if (to === "delivered" && !shift) throw new HttpError(409, "No hay turno abierto para entregar el pedido. Abre uno en Flujo de caja.");
      const order = await lockOrder(conn, businessId, id);
      if (order.status !== from) throw new HttpError(409, "Este pedido ya cambió de estado. Se actualizó la lista.");
      const deliveredAt = schemaFeatures().ordersDeliveredAt;
      if (to === "cancelled") {
        if (order.sale_id && order.sale_status === "paid") {
          throw new HttpError(409, "Este pedido tiene una venta registrada: anúlala en Venta antes de cancelarlo.");
        }
        if (refundMethod && shift) await refundDeposits(conn, businessId, id, { shiftId: shift.id, method: refundMethod, bank: refund?.transfer_bank });
        await conn.query(
          `UPDATE orders SET status = 'cancelled', notes = CONCAT_WS('\n', NULLIF(notes, ''), ?) WHERE id = ? AND business_id = ?`,
          [reason ? `Cancelado: ${reason}` : null, id, businessId],
        );
      } else if (to === "delivered") {
        await conn.query(`UPDATE orders SET status = 'delivered'${deliveredAt ? ", delivered_at = UTC_TIMESTAMP()" : ""} WHERE id = ? AND business_id = ?`, [id, businessId]);
      } else {
        await conn.query(`UPDATE orders SET status = 'pending'${deliveredAt ? ", delivered_at = NULL" : ""} WHERE id = ? AND business_id = ?`, [id, businessId]);
      }
    });
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "POST /api/orders/[id]/state");
  }
}
