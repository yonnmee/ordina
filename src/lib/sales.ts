import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "./db";
import { receiptsBySale } from "./fiscal/saleReceipts";
import { schemaFeatures } from "./schema";
import type { Expense, RecentSale, Sale } from "./types";

function iso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

export async function listSales(db: Queryable, businessId: string, shiftId: string): Promise<Sale[]> {
  return readSales(db, businessId, "shift_id", shiftId);
}

/** Una venta con sus productos y su comprobante fiscal, o null si no es de este negocio. */
export async function getSale(db: Queryable, businessId: string, id: string): Promise<Sale | null> {
  return (await readSales(db, businessId, "id", id))[0] ?? null;
}

async function readSales(db: Queryable, businessId: string, by: "shift_id" | "id", value: string): Promise<Sale[]> {
  const salesQuery = db.query<RowDataPacket[]>(
    `SELECT * FROM sales WHERE business_id = ? AND ${by} = ? ORDER BY created_at DESC, id`,
    [businessId, value],
  );
  const itemsQuery = db.query<RowDataPacket[]>(
    `SELECT si.* FROM sale_items si INNER JOIN sales s ON s.id = si.sale_id
      WHERE s.business_id = ? AND si.business_id = ? AND s.${by} = ?`,
    [businessId, businessId, value],
  );
  // A la vez: así la demora de red con la base se paga una sola vez.
  const [[rows], [items]] = await Promise.all([salesQuery, itemsQuery]);
  if (rows.length === 0) return [];
  const bySale = new Map<string, Sale["items"]>();
  for (const it of items) {
    const list = bySale.get(it.sale_id) ?? [];
    list.push({
      id: it.id,
      catalog_item_id: it.catalog_item_id ?? null,
      item_name: it.item_name,
      unit_price_cents: num(it.unit_price_cents),
      quantity: num(it.quantity),
      line_total_cents: num(it.line_total_cents),
    });
    bySale.set(it.sale_id, list);
  }
  const receipts = schemaFeatures().fiscal ? await receiptsBySale(db, businessId, rows.map((r) => r.id)) : new Map();
  return rows.map((r) => ({
    id: r.id,
    shift_id: r.shift_id,
    channel: r.channel,
    cash_cents: num(r.cash_cents),
    transfer_cents: num(r.transfer_cents),
    card_cents: num(r.card_cents),
    prepaid_cash_cents: num(r.prepaid_cash_cents),
    prepaid_transfer_cents: num(r.prepaid_transfer_cents),
    total_cents: num(r.total_cents),
    status: r.status,
    void_reason: r.void_reason ?? null,
    note: r.note ?? null,
    transfer_bank: r.transfer_bank ?? null,
    discount_percent: num(r.discount_percent),
    discount_cents: num(r.discount_cents),
    discount_authorized: !!r.discount_authorized,
    customer_name: r.customer_name ?? null,
    created_at: iso(r.created_at),
    items: bySale.get(r.id) ?? [],
    receipt: receipts.get(r.id) ?? null,
  }));
}

/**
 * Las ventas más recientes del negocio, de cualquier turno y también las anuladas.
 * `sales` no tiene índice por fecha. Como solo hay un turno abierto a la vez, las últimas N ventas están en los últimos N
 * turnos con ventas: se leen solo esos (idx_sales_business_shift) y no todo el historial.
 */
export async function listRecentSales(db: Queryable, businessId: string, limit = 5): Promise<RecentSale[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT s.id, ${schemaFeatures().salesCustomer ? "s.customer_name" : "NULL AS customer_name"}, s.total_cents, s.status, s.created_at, s.channel
       FROM (SELECT sh.id FROM shifts sh
              WHERE sh.business_id = ? AND (SELECT x.id FROM sales x WHERE x.business_id = ? AND x.shift_id = sh.id LIMIT 1) IS NOT NULL
              ORDER BY sh.opened_at DESC LIMIT ?) recent
      STRAIGHT_JOIN sales s ON s.business_id = ? AND s.shift_id = recent.id
      ORDER BY s.created_at DESC, s.id LIMIT ?`,
    [businessId, businessId, limit, businessId, limit],
  );
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id as string);
  const [[orders], receipts] = await Promise.all([
    // Las ventas de pedidos no guardan el cliente: está en el pedido.
    db.query<RowDataPacket[]>(`SELECT sale_id, customer_name FROM orders WHERE business_id = ? AND sale_id IN (?)`, [businessId, ids]),
    schemaFeatures().fiscal ? receiptsBySale(db, businessId, ids) : null,
  ]);
  const orderCustomer = new Map(orders.map((o) => [o.sale_id as string, o.customer_name as string]));
  return rows.map((r) => ({
    id: r.id,
    customer_name: r.customer_name ?? orderCustomer.get(r.id) ?? null,
    total_cents: num(r.total_cents),
    status: r.status,
    created_at: iso(r.created_at),
    channel: r.channel,
    ncf: receipts?.get(r.id)?.ncf ?? null,
  }));
}

export async function listExpenses(db: Queryable, businessId: string, shiftId: string): Promise<Expense[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT e.*, COALESCE(ec.name, e.category) AS category_name
       FROM expenses e LEFT JOIN expense_categories ec ON ec.id = e.category AND ec.business_id = e.business_id
      WHERE e.business_id = ? AND e.shift_id = ? ORDER BY e.created_at DESC, e.id`,
    [businessId, shiftId],
  );
  return rows.map((r) => ({
    id: r.id,
    shift_id: r.shift_id,
    category: r.category,
    category_name: r.category_name,
    payment_source: r.payment_source,
    amount_cents: num(r.amount_cents),
    description: r.description,
    status: r.status,
    void_reason: r.void_reason ?? null,
    created_at: iso(r.created_at),
  }));
}
