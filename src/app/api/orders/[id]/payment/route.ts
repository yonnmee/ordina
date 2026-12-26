import { requireBusinessSession } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { afterIssue } from "@/lib/fiscal/contingency";
import { handleError, HttpError, readJson } from "@/lib/http";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/labels";
import { chargeOrder, isPaid, lockOrder } from "@/lib/order-payment";
import { getOpenShift, isUuid } from "@/lib/queries";
import { schemaFeatures } from "@/lib/schema";

/**
 * Marca un pedido como pagado: registra UNA venta pagada en el turno abierto por el total del pedido.
 * Cuerpo: { method: 'efectivo' | 'tarjeta' | 'transferencia', transfer_bank?, fiscal?: { kind, tax_id?, name? } }
 * Necesita turno abierto. Si la venta se anula en Venta, el pedido vuelve a "Pendiente" de pago.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { businessId, userId } = await requireBusinessSession(request);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Pedido no encontrado.");
    const body = await readJson(request);
    const method = body.method as PaymentMethod;
    if (!PAYMENT_METHODS.includes(method)) throw new HttpError(400, "Elige el método de pago.");

    const { saleId, receipt } = await withTransaction(async (conn) => {
      // Igual que en Venta: primero el turno, luego el pedido.
      const shift = await getOpenShift(conn, businessId, { forUpdate: true });
      if (!shift) throw new HttpError(409, "No hay turno abierto para registrar el pago. Abre uno en Flujo de caja.");
      const order = await lockOrder(conn, businessId, id);
      if (order.status === "cancelled") throw new HttpError(409, "Este pedido está cancelado.");
      if (isPaid(order)) throw new HttpError(409, "Este pedido ya está pagado. Se actualizó la lista.");
      const charged = await chargeOrder(conn, businessId, order, shift.id, method, body.transfer_bank, { request: body.fiscal, userId });
      const sets = ["sale_id = ?"];
      const params: unknown[] = [charged.saleId];
      if (schemaFeatures().ordersPaidAt) sets.push("paid_at = UTC_TIMESTAMP()");
      if (schemaFeatures().ordersApp) {
        sets.push("payment_method = ?");
        params.push(method);
      }
      await conn.query(`UPDATE orders SET ${sets.join(", ")} WHERE id = ? AND business_id = ?`, [...params, id, businessId]);
      return charged;
    });
    if (receipt) afterIssue(businessId, [receipt]);
    return Response.json({ ok: true, sale_id: saleId, receipt: receipt && { id: receipt.id, ncf: receipt.ncf, is_contingency: receipt.is_contingency } });
  } catch (error) {
    return handleError(error, "POST /api/orders/[id]/payment");
  }
}
