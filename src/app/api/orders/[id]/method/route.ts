import { requireAdmin } from "@/lib/auth";
import { getDb, withTransaction } from "@/lib/db";
import { handleError, HttpError, readJson } from "@/lib/http";
import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/labels";
import { isPaid, lockOrder } from "@/lib/order-payment";
import { isUuid } from "@/lib/queries";
import { schemaFeatures } from "@/lib/schema";

/**
 * Anota el método de pago de un pedido que aún no se ha pagado.
 * Cuerpo: { method: 'efectivo' | 'tarjeta' | 'transferencia' }
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Pedido no encontrado.");
    await getDb(); // prepara la base (y detecta las columnas) antes de revisar qué hay
    if (!schemaFeatures().ordersApp) throw new HttpError(503, "Falta la migración 005 (db/migrations/005_app_orders.sql).");
    const body = await readJson(request);
    const method = body.method as PaymentMethod;
    if (!PAYMENT_METHODS.includes(method)) throw new HttpError(400, "Elige el método de pago.");
    await withTransaction(async (conn) => {
      const order = await lockOrder(conn, id);
      if (isPaid(order)) throw new HttpError(409, "Este pedido ya está pagado: su método no se puede cambiar.");
      await conn.query(`UPDATE orders SET payment_method = ? WHERE id = ?`, [method, id]);
    });
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "POST /api/orders/[id]/method");
  }
}
