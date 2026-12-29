import { requireBusinessSession } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { addDeposit, readDepositMethod } from "@/lib/deposits";
import { handleError, HttpError, readJson } from "@/lib/http";
import { isCents } from "@/lib/money";
import { isPaid, lockOrder } from "@/lib/order-payment";
import { getOpenShift, isUuid } from "@/lib/queries";

/**
 * Registra un abono de un pedido sin pagar: el dinero entra en el turno abierto.
 * Cuerpo: { amount_cents, method: 'efectivo' | 'tarjeta' | 'transferencia', transfer_bank? }
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Pedido no encontrado.");
    const body = await readJson(request);
    const amount = body.amount_cents;
    if (!isCents(amount, { allowZero: false })) throw new HttpError(400, "El abono no es un monto válido.");
    const method = readDepositMethod(body.method);
    await withTransaction(async (conn) => {
      // Igual que al cobrar: primero el turno, luego el pedido.
      const shift = await getOpenShift(conn, businessId, { forUpdate: true });
      if (!shift) throw new HttpError(409, "No hay turno abierto para recibir el abono. Abre uno en Flujo de caja.");
      const order = await lockOrder(conn, businessId, id);
      if (order.status === "cancelled") throw new HttpError(409, "Este pedido está cancelado.");
      if (isPaid(order)) throw new HttpError(409, "Este pedido ya está pagado. Se actualizó la lista.");
      if (order.deposit_cents + amount > order.total_cents) throw new HttpError(400, "El abono no puede ser mayor que lo que falta por pagar.");
      await addDeposit(conn, businessId, id, amount, { shiftId: shift.id, method, bank: body.transfer_bank });
    });
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/orders/[id]/deposits");
  }
}
