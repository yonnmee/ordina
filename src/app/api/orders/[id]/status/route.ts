import type { RowDataPacket } from "mysql2/promise";
import { requireAdmin } from "@/lib/auth";
import { num, withTransaction } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { NEXT_ORDER_STATUS, ORDER_STATUSES, type OrderStatus } from "@/lib/labels";
import { resolveTransferBank } from "@/lib/banks";
import { isCents } from "@/lib/money";
import { schemaFeatures } from "@/lib/schema";
import { getOpenShift, isUuid } from "@/lib/queries";
import type { Queryable } from "@/lib/db";

/** Anota la hora real de entrega (si la migración 007 está). */
async function markDelivered(conn: Queryable, id: string): Promise<void> {
  if (schemaFeatures().ordersDeliveredAt) await conn.query(`UPDATE orders SET delivered_at = UTC_TIMESTAMP() WHERE id = ?`, [id]);
}

type Payment = "cash" | "transfer" | "mixed" | "none";

/**
 * Cambia el estado de un pedido.
 * Cuerpo: { from, to, payment?, cash_cents?, transfer_cents?, transfer_bank?, reason? }
 * - from es el estado que ve la pantalla: si otro equipo ya lo cambió, se rechaza (409).
 * - Avanza un paso: pending → preparing → ready → delivered.
 * - Al entregar con payment cash/transfer/mixed se crea UNA venta pagada en el turno abierto
 *   (sales + sale_items) y queda en orders.sale_id. Con payment 'none' (ya cobrado en VENTA)
 *   no se crea venta, para no contar el ingreso dos veces.
 * - Cancelar solo se puede antes de entregar; un pedido entregado con venta se corrige anulando la venta.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Pedido no encontrado.");
    const body = await readJson(request);
    const from = body.from as OrderStatus;
    const to = body.to as OrderStatus;
    if (!ORDER_STATUSES.includes(from) || !ORDER_STATUSES.includes(to)) throw new HttpError(400, "Estado no válido.");

    const payment = (body.payment ?? "none") as Payment;
    if (to === "delivered" && !["cash", "transfer", "mixed", "none"].includes(payment)) {
      throw new HttpError(400, "Elige cómo se cobró el pedido.");
    }
    const reason = to === "cancelled" ? text(body.reason, "el motivo", { max: 500, required: false }) : null;

    const result = await withTransaction(async (conn) => {
      // Igual que en VENTA: primero el turno (si se va a cobrar), luego el pedido.
      const charging = to === "delivered" && payment !== "none";
      const shift = charging ? await getOpenShift(conn, { forUpdate: true }) : null;
      if (charging && !shift) throw new HttpError(409, "No hay turno abierto para registrar el cobro. Abre uno en AJUSTES.");

      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT id, channel, customer_name, status, total_cents, sale_id FROM orders WHERE id = ? FOR UPDATE`,
        [id],
      );
      const order = rows[0];
      if (!order) throw new HttpError(404, "Pedido no encontrado.");
      if (order.status !== from) throw new HttpError(409, "Este pedido ya cambió de estado. Se actualizó la lista.");

      if (to === "cancelled") {
        if (!["pending", "preparing", "ready"].includes(order.status)) {
          throw new HttpError(409, "Solo se pueden cancelar pedidos que no se han entregado.");
        }
        if (order.sale_id) throw new HttpError(409, "Este pedido tiene una venta registrada: anúlala en VENTA.");
        await conn.query(
          `UPDATE orders SET status = 'cancelled', notes = CONCAT_WS('\n', NULLIF(notes, ''), ?) WHERE id = ?`,
          [reason ? `Cancelado: ${reason}` : null, id],
        );
        return { sale_id: null };
      }

      if (NEXT_ORDER_STATUS[order.status as OrderStatus] !== to) throw new HttpError(409, "Ese cambio de estado no está permitido.");

      if (to !== "delivered" || !charging) {
        await conn.query(`UPDATE orders SET status = ? WHERE id = ?`, [to, id]);
        if (to === "delivered") await markDelivered(conn, id);
        return { sale_id: null };
      }

      // Entregar y cobrar: una sola venta por pedido.
      if (order.sale_id) throw new HttpError(409, "Este pedido ya tiene una venta registrada.");
      const total = num(order.total_cents);
      let cash = 0;
      let transfer = 0;
      if (payment === "cash") cash = total;
      else if (payment === "transfer") transfer = total;
      else {
        if (!isCents(body.cash_cents) || !isCents(body.transfer_cents)) {
          throw new HttpError(400, "Escribe cuánto es en efectivo y cuánto por transferencia.");
        }
        cash = body.cash_cents;
        transfer = body.transfer_cents;
        if (cash + transfer !== total) throw new HttpError(400, "Efectivo + transferencia debe ser igual al total del pedido.");
      }

      const [items] = await conn.query<RowDataPacket[]>(
        `SELECT catalog_item_id, item_name, qty, unit_price_cents FROM order_items WHERE order_id = ?`,
        [id],
      );
      if (items.length === 0) throw new HttpError(409, "El pedido no tiene productos.");
      const itemsTotal = items.reduce((s, it) => s + num(it.unit_price_cents) * num(it.qty), 0);
      if (itemsTotal !== total) throw new HttpError(409, "El total del pedido no coincide con sus productos.");

      const bank = await resolveTransferBank(conn, body.transfer_bank, transfer);
      const saleId = crypto.randomUUID();
      const saleNote = `Pedido · ${order.customer_name}`.slice(0, 1000);
      // Si la base todavía no acepta 'app' en ventas (migración 004 sin correr), se anota como WhatsApp.
      const saleChannel = order.channel === "app" && !schemaFeatures().salesApp ? "whatsapp" : order.channel;
      if (schemaFeatures().salesTransferBank) {
        await conn.query(
          `INSERT INTO sales (id, shift_id, channel, cash_cents, transfer_cents, total_cents, status, note, transfer_bank)
           VALUES (?, ?, ?, ?, ?, ?, 'paid', ?, ?)`,
          [saleId, shift!.id, saleChannel, cash, transfer, total, saleNote, bank],
        );
      } else {
        await conn.query(
          `INSERT INTO sales (id, shift_id, channel, cash_cents, transfer_cents, total_cents, status, note)
           VALUES (?, ?, ?, ?, ?, ?, 'paid', ?)`,
          [saleId, shift!.id, saleChannel, cash, transfer, total, saleNote],
        );
      }
      for (const it of items) {
        const qty = num(it.qty);
        const price = num(it.unit_price_cents);
        await conn.query(
          `INSERT INTO sale_items (id, sale_id, catalog_item_id, item_name, unit_price_cents, quantity, line_total_cents)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [crypto.randomUUID(), saleId, it.catalog_item_id ?? null, it.item_name, price, qty, price * qty],
        );
      }
      await conn.query(`UPDATE orders SET status = 'delivered', sale_id = ? WHERE id = ?`, [saleId, id]);
      await markDelivered(conn, id);
      return { sale_id: saleId };
    });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return handleError(error, "POST /api/orders/[id]/status");
  }
}
