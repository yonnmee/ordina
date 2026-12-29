import { requireBusinessSession } from "@/lib/auth";
import { getDb, withTransaction } from "@/lib/db";
import { addDeposit, readDepositMethod } from "@/lib/deposits";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isCents } from "@/lib/money";
import { listOrders, nextOrderNumber, resolveLines } from "@/lib/orders";
import { getOpenShift } from "@/lib/queries";
import { schemaFeatures } from "@/lib/schema";

/** Pedidos recientes, con los activos primero. */
export async function GET(request: Request) {
  try {
    const { businessId } = await requireBusinessSession(request);
    return Response.json({ orders: await listOrders(await getDb(), businessId) });
  } catch (error) {
    return handleError(error, "GET /api/orders");
  }
}

/**
 * Crea un pedido en estado 'pending' (pedido + líneas en una transacción).
 * Cuerpo: { channel, customer_name, customer_phone?, scheduled_for? (ISO), deposit_cents?, deposit_method?, deposit_bank?, notes?, taken_by?,
 *           items: [{ catalog_item_id, quantity } | { catalog_item_id: null, item_name, unit_price_cents, quantity }] }
 * Si trae abono, ese dinero entra en el turno abierto (hace falta uno). El resto se cobra después, y ahí sale la venta.
 */
export async function POST(request: Request) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const body = await readJson(request);
    const channel = body.channel;
    // Los pedidos creados aquí son de mostrador; los de la app entran por /api/integrations/app-orders.
    if (channel !== "counter") throw new HttpError(400, "El origen del pedido no es válido. Recarga la página.");
    const customerName = text(body.customer_name, "el nombre del cliente", { max: 120 })!;
    const phone = text(body.customer_phone, "el teléfono", { max: 30, required: false });
    if (phone && !/^[0-9+\-\s().]{7,30}$/.test(phone)) throw new HttpError(400, "El teléfono no es válido.");
    const notes = text(body.notes, "la nota", { max: 1000, required: false });
    const takenBy = text(body.taken_by, "quién tomó el pedido", { max: 100, required: false });

    let scheduledFor: Date | null = null;
    if (body.scheduled_for !== undefined && body.scheduled_for !== null && body.scheduled_for !== "") {
      if (typeof body.scheduled_for !== "string") throw new HttpError(400, "La fecha de entrega no es válida.");
      const date = new Date(body.scheduled_for);
      if (Number.isNaN(date.getTime())) throw new HttpError(400, "La fecha de entrega no es válida.");
      if (date.getTime() < Date.now() - 24 * 60 * 60 * 1000) throw new HttpError(400, "La fecha de entrega ya pasó.");
      scheduledFor = date;
    }

    const deposit = body.deposit_cents ?? 0;
    if (!isCents(deposit)) throw new HttpError(400, "El abono no es válido.");

    const depositMethod = deposit > 0 ? readDepositMethod(body.deposit_method) : null;

    const id = await withTransaction(async (conn) => {
      // El turno primero, como al cobrar.
      const shift = depositMethod ? await getOpenShift(conn, businessId, { forUpdate: true }) : null;
      if (depositMethod && !shift) throw new HttpError(409, "No hay turno abierto para recibir el abono. Abre uno en Flujo de caja o crea el pedido sin abono.");
      const lines = await resolveLines(conn, businessId, body.items, { maxName: 120 });
      const total = lines.reduce((sum, l) => sum + l.unit_price_cents * l.quantity, 0);
      if (!(total > 0)) throw new HttpError(400, "El total del pedido debe ser mayor que cero.");
      if (!Number.isSafeInteger(total) || total > 2_000_000_000) throw new HttpError(400, "El total es demasiado alto.");
      if (deposit > total) throw new HttpError(400, "El abono no puede ser mayor que el total.");

      const orderId = crypto.randomUUID();
      const orderNumber = await nextOrderNumber(conn, businessId); // primero el contador: evita bloqueos cruzados
      if (schemaFeatures().ordersTakenBy) {
        await conn.query(
          `INSERT INTO orders (id, business_id, channel, customer_name, customer_phone, scheduled_for, status, total_cents, deposit_cents, notes, taken_by)
           VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`,
          [orderId, businessId, channel, customerName, phone, scheduledFor, total, 0, notes, takenBy],
        );
      } else {
        await conn.query(
          `INSERT INTO orders (id, business_id, channel, customer_name, customer_phone, scheduled_for, status, total_cents, deposit_cents, notes)
           VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
          [orderId, businessId, channel, customerName, phone, scheduledFor, total, 0, notes],
        );
      }
      if (orderNumber !== null) await conn.query(`UPDATE orders SET order_number = ? WHERE id = ? AND business_id = ?`, [orderNumber, orderId, businessId]);
      for (const l of lines) {
        await conn.query(
          `INSERT INTO order_items (id, business_id, order_id, catalog_item_id, item_name, qty, unit_price_cents)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [crypto.randomUUID(), businessId, orderId, l.catalog_item_id, l.item_name, l.quantity, l.unit_price_cents],
        );
      }
      if (depositMethod && shift) await addDeposit(conn, businessId, orderId, deposit, { shiftId: shift.id, method: depositMethod, bank: body.deposit_bank });
      return orderId;
    });
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/orders");
  }
}
