import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { getBusiness } from "./accounts";
import { resolveTransferBank } from "./banks";
import { num, type Queryable } from "./db";
import { depositsByOrder } from "./deposits";
import type { Receipt } from "./fiscal/receipts";
import { issueForSale, resolveSaleFiscal } from "./fiscal/saleReceipts";
import type { Indicator } from "./fiscal/tax";
import { HttpError } from "./http";
import { PAYMENT_METHOD_LABEL, type PaymentMethod } from "./labels";
import { formatRD } from "./money";
import { splitOrderPayment } from "./order-split";
import { applySaleCosts } from "./recipes";
import { schemaFeatures } from "./schema";

export type LockedOrder = {
  id: string;
  channel: string;
  customer_name: string;
  status: string;
  total_cents: number;
  deposit_cents: number;
  sale_id: string | null;
  /** Estado de la venta ligada: 'paid', 'voided' o null. */
  sale_status: "paid" | "voided" | null;
  paid_at: unknown;
};

/** Lee y bloquea el pedido (FOR UPDATE) con el estado de su venta. 404 si no existe. */
export async function lockOrder(conn: Queryable, businessId: string, id: string): Promise<LockedOrder> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT id, channel, customer_name, status, total_cents, deposit_cents, sale_id${schemaFeatures().ordersPaidAt ? ", paid_at" : ""}
       FROM orders WHERE id = ? AND business_id = ? FOR UPDATE`,
    [id, businessId],
  );
  const r = rows[0];
  if (!r) throw new HttpError(404, "Pedido no encontrado.");
  let saleStatus: LockedOrder["sale_status"] = null;
  if (r.sale_id) {
    const [s] = await conn.query<RowDataPacket[]>(`SELECT status FROM sales WHERE id = ? AND business_id = ?`, [r.sale_id, businessId]);
    saleStatus = s[0]?.status ?? null;
  }
  return {
    id: String(r.id),
    channel: String(r.channel),
    customer_name: String(r.customer_name),
    status: String(r.status),
    total_cents: num(r.total_cents),
    deposit_cents: num(r.deposit_cents),
    sale_id: r.sale_id ?? null,
    sale_status: saleStatus,
    paid_at: r.paid_at ?? null,
  };
}

export function isPaid(o: LockedOrder): boolean {
  return o.sale_id ? o.sale_status === "paid" : !!o.paid_at || (!schemaFeatures().ordersPaidAt && o.status === "delivered");
}

/**
 * Registra el cobro de un pedido como UNA venta pagada en el turno abierto (sales + sale_items), por el total.
 * `method` es cómo se paga el resto: lo que ya se abonó va en prepaid_* y no vuelve a sumar a la caja de este turno.
 * Efectivo entra a caja; tarjeta y transferencia van como "transferencia" (no entran a caja),
 * y la nota de la venta dice el método. Si toca, emite el comprobante fiscal en la misma transacción.
 */
export async function chargeOrder(
  conn: Queryable,
  businessId: string,
  order: LockedOrder,
  shiftId: string,
  method: PaymentMethod,
  rawBank: unknown,
  fiscalRequest: { request: unknown; userId: string },
): Promise<{ saleId: string; receipt: Receipt | null }> {
  const fiscal = await resolveSaleFiscal(conn, businessId, fiscalRequest.request);
  if (fiscal?.exempt) throw new HttpError(409, "Este cliente está exento de ITBIS y el pedido tiene precios con ITBIS: cóbralo desde Venta.");
  const withTax = schemaFeatures().fiscal;
  const total = order.total_cents;
  const [items] = await conn.query<RowDataPacket[]>(
    `SELECT oi.catalog_item_id, oi.item_name, oi.qty, oi.unit_price_cents${withTax ? ", ci.billing_indicator" : ""}
       FROM order_items oi LEFT JOIN catalog_items ci ON ci.id = oi.catalog_item_id AND ci.business_id = oi.business_id
      WHERE oi.order_id = ? AND oi.business_id = ?`,
    [order.id, businessId],
  );
  if (items.length === 0) throw new HttpError(409, "El pedido no tiene productos.");
  const itemsTotal = items.reduce((s, it) => s + num(it.unit_price_cents) * num(it.qty), 0);
  if (itemsTotal !== total) throw new HttpError(409, "El total del pedido no coincide con sus productos.");
  if (!(total > 0)) throw new HttpError(409, "El pedido no tiene monto para cobrar.");

  const deposits = (await depositsByOrder(conn, businessId, [order.id])).get(order.id) ?? [];
  const split = splitOrderPayment(total, deposits, method);
  if (!split) throw new HttpError(409, "Los abonos de este pedido pasan de su total.");
  const { cash_cents: cash, transfer_cents: transfer, card_cents: card } = split;
  const prepaid = split.prepaid_cash_cents + split.prepaid_transfer_cents;
  // El banco anotado en la venta es el del resto; el de cada abono está en order_deposits.
  const bank = method === "transferencia" ? await resolveTransferBank(conn, businessId, rawBank, split.rest_cents) : null;
  const symbol = prepaid > 0 ? (await getBusiness(conn, businessId))?.currency_symbol : undefined;
  const saleId = crypto.randomUUID();
  const paidWith = [prepaid > 0 && `Abono ${formatRD(prepaid, symbol)}`, split.rest_cents > 0 && PAYMENT_METHOD_LABEL[method]].filter(Boolean).join(" + ");
  const saleNote = `Pedido · ${order.customer_name} · ${paidWith}`.slice(0, 1000);
  // Si la base todavía no acepta 'app' en ventas, se anota como WhatsApp.
  const channel = order.channel === "app" && !schemaFeatures().salesApp ? "whatsapp" : order.channel;
  if (schemaFeatures().salesTransferBank) {
    await conn.query(
      `INSERT INTO sales (id, business_id, shift_id, channel, cash_cents, transfer_cents, total_cents, status, note, transfer_bank)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?)`,
      [saleId, businessId, shiftId, channel, cash, transfer, total, saleNote, bank],
    );
  } else {
    await conn.query(
      `INSERT INTO sales (id, business_id, shift_id, channel, cash_cents, transfer_cents, total_cents, status, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'paid', ?)`,
      [saleId, businessId, shiftId, channel, cash, transfer, total, saleNote],
    );
  }
  if (prepaid > 0) {
    await conn.query(`UPDATE sales SET prepaid_cash_cents = ?, prepaid_transfer_cents = ? WHERE id = ?`, [split.prepaid_cash_cents, split.prepaid_transfer_cents, saleId]);
  }
  for (const it of items) {
    const qty = num(it.qty);
    const price = num(it.unit_price_cents);
    await conn.query(
      `INSERT INTO sale_items (id, business_id, sale_id, catalog_item_id, item_name, unit_price_cents, quantity, line_total_cents${withTax ? ", billing_indicator" : ""})
       VALUES (?, ?, ?, ?, ?, ?, ?, ?${withTax ? ", ?" : ""})`,
      [
        crypto.randomUUID(),
        businessId,
        saleId,
        it.catalog_item_id ?? null,
        it.item_name,
        price,
        qty,
        price * qty,
        ...(withTax ? [it.billing_indicator ?? 1] : []),
      ],
    );
  }
  await applySaleCosts(conn, businessId, saleId, shiftId);
  if (withTax && card > 0) await conn.query(`UPDATE sales SET card_cents = ? WHERE id = ?`, [card, saleId]);
  const receipt = fiscal
    ? await issueForSale(conn, fiscal, {
        id: saleId,
        shift_id: shiftId,
        lines: items.map((it) => ({
          item_name: it.item_name,
          unit_price_cents: num(it.unit_price_cents),
          quantity: num(it.qty),
          billing_indicator: (it.billing_indicator ?? 1) as Indicator,
        })),
        discount_cents: 0,
        cash_cents: cash,
        transfer_cents: transfer,
        card_cents: card,
        created_by: fiscalRequest.userId,
      })
    : null;
  return { saleId, receipt };
}
