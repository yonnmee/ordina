import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { resolveTransferBank } from "./banks";
import { num, type Queryable } from "./db";
import { HttpError } from "./http";
import { PAYMENT_METHODS, type PaymentMethod } from "./labels";
import { schemaFeatures } from "./schema";
import type { DepositMovement, OrderDeposit } from "./types";

/*
 * Abonos de pedidos (order_deposits, migración 016). Un abono es dinero que entra en el turno en que se recibe; no es una
 * venta: la venta sale al cobrar el pedido, por el total, y ahí el abono se resta de lo que entra a la caja.
 * - active: abono vigente del pedido. - refunded: se devolvió (la salida es otra fila, kind 'refund'). - voided: anotado por error.
 * orders.deposit_cents es siempre la suma de los abonos vigentes.
 */

const method = (value: unknown): PaymentMethod | null => (PAYMENT_METHODS.includes(value as PaymentMethod) ? (value as PaymentMethod) : null);

/** Valida cómo entra o sale el dinero de un abono. */
export function readDepositMethod(value: unknown): PaymentMethod {
  const found = method(value);
  if (!found) throw new HttpError(400, "Elige si el abono es en efectivo, tarjeta o transferencia.");
  return found;
}

/** Abonos vigentes de los pedidos dados. */
export async function depositsByOrder(db: Queryable, businessId: string, orderIds: string[]): Promise<Map<string, OrderDeposit[]>> {
  const out = new Map<string, OrderDeposit[]>();
  if (orderIds.length === 0) return out;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT d.id, d.order_id, d.shift_id, d.method, d.amount_cents, d.created_at, s.status AS shift_status
       FROM order_deposits d LEFT JOIN shifts s ON s.id = d.shift_id
      WHERE d.business_id = ? AND d.order_id IN (?) AND d.kind = 'deposit' AND d.status = 'active'
      ORDER BY d.created_at, d.id`,
    [businessId, orderIds],
  );
  for (const r of rows) {
    const list = out.get(r.order_id) ?? [];
    list.push({
      id: r.id,
      method: method(r.method),
      amount_cents: num(r.amount_cents),
      created_at: (r.created_at as Date).toISOString(),
      can_void: r.shift_id === null || r.shift_status === "open",
    });
    out.set(r.order_id, list);
  }
  return out;
}

/** Deja orders.deposit_cents igual a la suma de los abonos vigentes. */
async function syncOrder(conn: Queryable, businessId: string, orderId: string): Promise<void> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT COALESCE(SUM(amount_cents), 0) AS total FROM order_deposits WHERE business_id = ? AND order_id = ? AND kind = 'deposit' AND status = 'active'`,
    [businessId, orderId],
  );
  await conn.query(`UPDATE orders SET deposit_cents = ? WHERE id = ? AND business_id = ?`, [num(rows[0].total), orderId, businessId]);
}

type Money = { shiftId: string; method: PaymentMethod; bank: unknown };

async function insertMovement(conn: Queryable, businessId: string, orderId: string, kind: "deposit" | "refund", amount: number, how: Money) {
  const bank = how.method === "transferencia" ? await resolveTransferBank(conn, businessId, how.bank, amount) : null;
  await conn.query(
    `INSERT INTO order_deposits (id, business_id, order_id, shift_id, kind, method, amount_cents, transfer_bank) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [crypto.randomUUID(), businessId, orderId, how.shiftId, kind, how.method, amount, bank],
  );
}

/** Anota un abono en el turno abierto. Quien llama ya bloqueó el turno y el pedido, y revisó que no pase del total. */
export async function addDeposit(conn: Queryable, businessId: string, orderId: string, amount: number, how: Money): Promise<void> {
  await insertMovement(conn, businessId, orderId, "deposit", amount, how);
  await syncOrder(conn, businessId, orderId);
}

/** Devuelve todos los abonos vigentes: el dinero sale del turno abierto. Devuelve cuánto salió. */
export async function refundDeposits(conn: Queryable, businessId: string, orderId: string, how: Money): Promise<number> {
  const active = (await depositsByOrder(conn, businessId, [orderId])).get(orderId) ?? [];
  const total = active.reduce((s, d) => s + d.amount_cents, 0);
  if (total === 0) throw new HttpError(409, "Este pedido no tiene abono para devolver. Se actualizó la lista.");
  await insertMovement(conn, businessId, orderId, "refund", total, how);
  await conn.query(`UPDATE order_deposits SET status = 'refunded' WHERE business_id = ? AND id IN (?)`, [businessId, active.map((d) => d.id)]);
  await syncOrder(conn, businessId, orderId);
  return total;
}

/** Anula un abono anotado por error. Solo mientras su turno siga abierto, para no cambiar un cierre ya hecho. */
export async function voidDeposit(conn: Queryable, businessId: string, orderId: string, depositId: string, reason: string): Promise<void> {
  const deposit = (await depositsByOrder(conn, businessId, [orderId])).get(orderId)?.find((d) => d.id === depositId);
  if (!deposit) throw new HttpError(409, "Este abono ya no está vigente. Se actualizó la lista.");
  if (!deposit.can_void) throw new HttpError(409, "Ese abono entró en un turno que ya cerró y no se puede anular.");
  await conn.query(`UPDATE order_deposits SET status = 'voided', void_reason = ? WHERE id = ? AND business_id = ?`, [reason, depositId, businessId]);
  await syncOrder(conn, businessId, orderId);
}

/** Abonos recibidos y devueltos en un turno, con el cliente del pedido. */
export async function listDepositMovements(db: Queryable, businessId: string, shiftId: string): Promise<DepositMovement[]> {
  const number = schemaFeatures().ordersNumber ? "o.order_number" : "NULL";
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT d.id, d.kind, d.method, d.amount_cents, d.transfer_bank, d.status, d.created_at, o.customer_name, ${number} AS order_number
       FROM order_deposits d INNER JOIN orders o ON o.id = d.order_id
      WHERE d.business_id = ? AND o.business_id = ? AND d.shift_id = ? ORDER BY d.created_at DESC, d.id`,
    [businessId, businessId, shiftId],
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    method: method(r.method),
    amount_cents: num(r.amount_cents),
    transfer_bank: r.transfer_bank ?? null,
    voided: r.status === "voided",
    customer_name: r.customer_name,
    order_number: r.order_number === null ? null : num(r.order_number),
    created_at: (r.created_at as Date).toISOString(),
  }));
}
