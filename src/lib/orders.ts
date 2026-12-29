import "server-only";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "./db";
import { depositsByOrder } from "./deposits";
import { HttpError, text } from "./http";
import { isCents } from "./money";
import { schemaFeatures } from "./schema";
import type { Order } from "./types";

function iso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

/**
 * Pedidos recientes: primero los activos (pendiente, preparando, listo) y luego los demás.
 * Las tablas de 002_orders_inventory.sql usan collation utf8mb4_bin; por eso los artículos y
 * la venta vinculada se buscan aparte (IN (?)) en vez de con JOIN contra tablas de 001.
 */
export async function listOrders(db: Queryable, businessId: string, limit = 300): Promise<Order[]> {
  const { ordersTakenBy, ordersApp, ordersNumber, ordersDeliveredAt, ordersPaidAt } = schemaFeatures();
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, channel, customer_name, customer_phone, scheduled_for, status, total_cents, deposit_cents,
            sale_id, notes, created_at${ordersTakenBy ? ", taken_by" : ""}${
              ordersApp ? ", external_order_id, fulfillment, delivery_address, payment_method, cash_tendered_cents" : ""
            }${ordersNumber ? ", order_number" : ""}${ordersDeliveredAt ? ", delivered_at" : ""}${ordersPaidAt ? ", paid_at" : ""}
       FROM orders
      WHERE business_id = ?
      ORDER BY CASE status WHEN 'ready' THEN 0 WHEN 'preparing' THEN 1 WHEN 'pending' THEN 2 ELSE 3 END,
               CASE WHEN status IN ('pending', 'preparing', 'ready') THEN COALESCE(scheduled_for, created_at) END ASC,
               created_at DESC
      LIMIT ?`,
    [businessId, limit],
  );
  if (rows.length === 0) return [];

  const ids = rows.map((r) => String(r.id));
  const itemsQuery = db.query<RowDataPacket[]>(
    `SELECT id, order_id, catalog_item_id, item_name, qty, unit_price_cents FROM order_items WHERE business_id = ? AND order_id IN (?)`,
    [businessId, ids],
  );
  const saleIds = rows.map((r) => r.sale_id).filter((v): v is string => typeof v === "string" && v !== "");
  const salesQuery =
    saleIds.length > 0
      ? db.query<RowDataPacket[]>(`SELECT id, status FROM sales WHERE business_id = ? AND id IN (?)`, [businessId, saleIds])
      : Promise.resolve([[] as RowDataPacket[]] as const);
  const withDeposit = rows.filter((r) => num(r.deposit_cents) > 0).map((r) => String(r.id));
  const [[items], [sales], deposits] = await Promise.all([itemsQuery, salesQuery, depositsByOrder(db, businessId, withDeposit)]);
  const byOrder = new Map<string, Order["items"]>();
  for (const it of items) {
    const list = byOrder.get(it.order_id) ?? [];
    list.push({
      id: it.id,
      catalog_item_id: it.catalog_item_id ?? null,
      item_name: it.item_name,
      qty: num(it.qty),
      unit_price_cents: num(it.unit_price_cents),
    });
    byOrder.set(it.order_id, list);
  }

  const saleStatus = new Map<string, "paid" | "voided">(sales.map((r) => [String(r.id), r.status]));

  return rows.map((r) => {
    const saleState = r.sale_id ? (saleStatus.get(String(r.sale_id)) ?? null) : null;
    return {
    id: r.id,
    channel: r.channel,
    customer_name: r.customer_name,
    customer_phone: r.customer_phone ?? null,
    scheduled_for: r.scheduled_for ? iso(r.scheduled_for) : null,
    status: r.status,
    total_cents: num(r.total_cents),
    deposit_cents: num(r.deposit_cents),
    deposits: deposits.get(String(r.id)) ?? [],
    sale_id: r.sale_id ?? null,
    sale_status: r.sale_id ? (saleStatus.get(String(r.sale_id)) ?? null) : null,
    notes: r.notes ?? null,
    taken_by: r.taken_by ?? null,
    external_order_id: r.external_order_id ?? null,
    fulfillment: r.fulfillment === "recoger" || r.fulfillment === "delivery" ? r.fulfillment : null,
    delivery_address: r.delivery_address ?? null,
    payment_method: r.payment_method === "efectivo" || r.payment_method === "tarjeta" || r.payment_method === "transferencia" ? r.payment_method : null,
    cash_tendered_cents: r.cash_tendered_cents === null || r.cash_tendered_cents === undefined ? null : num(r.cash_tendered_cents),
    order_number: r.order_number === null || r.order_number === undefined ? null : num(r.order_number),
    delivered_at: r.delivered_at ? iso(r.delivered_at) : null,
    paid: r.sale_id ? saleState === "paid" : !!r.paid_at || (!ordersPaidAt && r.status === "delivered"),
    paid_at: r.paid_at ? iso(r.paid_at) : null,
    created_at: iso(r.created_at),
    items: byOrder.get(r.id) ?? [],
    };
  });
}

export type ResolvedLine = { catalog_item_id: string | null; item_name: string; unit_price_cents: number; quantity: number };

/**
 * Valida las líneas que manda el navegador. Los productos de catálogo toman nombre y precio
 * de catalog_items (nunca del navegador); los productos libres traen nombre y precio.
 */
export async function resolveLines(db: Queryable, businessId: string, raw: unknown, { maxName }: { maxName: number }): Promise<ResolvedLine[]> {
  if (!Array.isArray(raw) || raw.length === 0) throw new HttpError(400, "Agrega al menos un producto.");
  if (raw.length > 100) throw new HttpError(400, "Demasiados productos en un solo pedido.");
  const list = raw as Record<string, unknown>[];
  const ids = [...new Set(list.map((i) => i?.catalog_item_id).filter((v): v is string => typeof v === "string"))];
  const catalog = new Map<string, { name: string; price_cents: number; is_active: boolean }>();
  if (ids.length > 0) {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT id, name, price_cents, is_active FROM catalog_items WHERE business_id = ? AND id IN (?)`,
      [businessId, ids],
    );
    for (const r of rows) catalog.set(r.id, { name: r.name, price_cents: num(r.price_cents), is_active: !!r.is_active });
  }
  return list.map((item) => {
    const quantity = item?.quantity;
    if (!Number.isSafeInteger(quantity) || (quantity as number) < 1 || (quantity as number) > 1000) {
      throw new HttpError(400, "Cantidad no válida en un producto (de 1 a 1000).");
    }
    if (typeof item.catalog_item_id === "string") {
      const found = catalog.get(item.catalog_item_id);
      if (!found || !found.is_active) throw new HttpError(400, "Un producto del pedido ya no está disponible.");
      return {
        catalog_item_id: item.catalog_item_id,
        item_name: found.name.slice(0, maxName),
        unit_price_cents: found.price_cents,
        quantity: quantity as number,
      };
    }
    if (item.catalog_item_id !== null && item.catalog_item_id !== undefined) throw new HttpError(400, "Producto no válido.");
    const name = text(item.item_name, "el nombre del producto libre", { max: maxName })!;
    if (!isCents(item.unit_price_cents)) throw new HttpError(400, "Precio no válido en el producto libre.");
    return { catalog_item_id: null, item_name: name, unit_price_cents: item.unit_price_cents, quantity: quantity as number };
  });
}

/**
 * Siguiente número de orden (1, 2, 3…), o null si la migración 007 no está.
 * Llamar al principio de la transacción que crea el pedido: el UPDATE bloquea la fila del
 * contador hasta el commit, así dos pedidos a la vez nunca reciben el mismo número.
 */
export async function nextOrderNumber(conn: Queryable, businessId: string): Promise<number | null> {
  if (!schemaFeatures().ordersNumber) return null;
  // Un contador por negocio: "o:" + business_id (38 caracteres, cabe en order_counters.name).
  const name = `o:${businessId}`;
  let [res] = await conn.query<ResultSetHeader>(`UPDATE order_counters SET value = value + 1 WHERE name = ?`, [name]);
  if (res.affectedRows === 0) {
    // Primera vez de este negocio: arranca después del número más alto que ya tenga.
    await conn.query(
      `INSERT IGNORE INTO order_counters (name, value)
       SELECT ?, COALESCE(MAX(order_number), 0) FROM orders WHERE business_id = ?`,
      [name, businessId],
    );
    [res] = await conn.query<ResultSetHeader>(`UPDATE order_counters SET value = value + 1 WHERE name = ?`, [name]);
  }
  const [rows] = await conn.query<RowDataPacket[]>(`SELECT value FROM order_counters WHERE name = ?`, [name]);
  return num(rows[0]?.value);
}
