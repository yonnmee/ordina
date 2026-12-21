import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "./db";
import { BUSINESS_UTC_OFFSET } from "./time";
import type { Channel, PaymentSource } from "./labels";
import type { Report, Shift, ShiftClosing, ShiftTotals } from "./types";

function iso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function toShift(row: RowDataPacket): Shift {
  return {
    id: row.id,
    business_date: String(row.business_date),
    opened_by: row.opened_by,
    opened_at: iso(row.opened_at),
    opening_cash_cents: num(row.opening_cash_cents),
    status: row.status,
  };
}

const SHIFT_COLUMNS = "id, business_date, opened_by, opened_at, opening_cash_cents, status";

export async function getOpenShift(db: Queryable, { forUpdate = false } = {}): Promise<Shift | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${SHIFT_COLUMNS} FROM shifts WHERE status = 'open' ORDER BY opened_at DESC LIMIT 1${forUpdate ? " FOR UPDATE" : ""}`,
  );
  return rows[0] ? toShift(rows[0]) : null;
}

export async function getShift(db: Queryable, id: string, { forUpdate = false } = {}): Promise<Shift | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${SHIFT_COLUMNS} FROM shifts WHERE id = ?${forUpdate ? " FOR UPDATE" : ""}`,
    [id],
  );
  return rows[0] ? toShift(rows[0]) : null;
}

/** El turno abierto si existe; si no, el último creado (igual que daily_report.sql). */
export async function getDefaultShift(db: Queryable): Promise<Shift | null> {
  const open = await getOpenShift(db);
  if (open) return open;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${SHIFT_COLUMNS} FROM shifts ORDER BY opened_at DESC LIMIT 1`,
  );
  return rows[0] ? toShift(rows[0]) : null;
}

export async function listShifts(db: Queryable, limit = 60): Promise<Shift[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${SHIFT_COLUMNS} FROM shifts ORDER BY opened_at DESC LIMIT ?`,
    [limit],
  );
  return rows.map(toShift);
}

/**
 * Cuadre del turno, con las mismas reglas que db/queries/daily_report.sql:
 * solo ventas 'paid' y gastos 'active'.
 */
export async function computeShiftTotals(db: Queryable, shift: Shift): Promise<ShiftTotals> {
  const [salesRows] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n,
            COALESCE(SUM(cash_cents), 0) AS cash,
            COALESCE(SUM(transfer_cents), 0) AS transfer,
            COALESCE(SUM(total_cents), 0) AS total
       FROM sales WHERE shift_id = ? AND status = 'paid'`,
    [shift.id],
  );
  const [expenseRows] = await db.query<RowDataPacket[]>(
    `SELECT COALESCE(SUM(CASE WHEN payment_source = 'cash_drawer' THEN amount_cents ELSE 0 END), 0) AS cash,
            COALESCE(SUM(CASE WHEN payment_source = 'transfer' THEN amount_cents ELSE 0 END), 0) AS transfer,
            COALESCE(SUM(amount_cents), 0) AS total
       FROM expenses WHERE shift_id = ? AND status = 'active'`,
    [shift.id],
  );
  const s = salesRows[0];
  const e = expenseRows[0];
  const sales_cash_cents = num(s.cash);
  const sales_transfer_cents = num(s.transfer);
  const sales_total_cents = num(s.total);
  const expenses_cash_cents = num(e.cash);
  const expenses_transfer_cents = num(e.transfer);
  const expenses_total_cents = num(e.total);
  return {
    opening_cash_cents: shift.opening_cash_cents,
    sales_cash_cents,
    sales_transfer_cents,
    sales_total_cents,
    sales_count: num(s.n),
    expenses_cash_cents,
    expenses_transfer_cents,
    expenses_total_cents,
    expected_cash_cents: shift.opening_cash_cents + sales_cash_cents - expenses_cash_cents,
    net_balance_cents: sales_total_cents - expenses_total_cents,
  };
}

export async function getClosing(db: Queryable, shiftId: string): Promise<ShiftClosing | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT * FROM shift_closings WHERE shift_id = ?`, [shiftId]);
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    shift_id: r.shift_id,
    closed_by: r.closed_by,
    closed_at: iso(r.closed_at),
    sales_cash_cents: num(r.sales_cash_cents),
    sales_transfer_cents: num(r.sales_transfer_cents),
    expenses_cash_cents: num(r.expenses_cash_cents),
    expenses_transfer_cents: num(r.expenses_transfer_cents),
    expected_cash_cents: num(r.expected_cash_cents),
    counted_cash_cents: num(r.counted_cash_cents),
    difference_cents: num(r.difference_cents),
    closing_note: r.closing_note ?? null,
  };
}

/** Reporte de un turno elegido, con filtro de canal opcional para las ventas. */
export async function buildReport(db: Queryable, shift: Shift, channel: Channel | null): Promise<Report> {
  const channelSql = channel ? " AND channel = ?" : "";
  const channelSqlS = channel ? " AND s.channel = ?" : "";
  const params = (extra: unknown[] = []) => [shift.id, ...(channel ? [channel] : []), ...extra];

  const totals = await computeShiftTotals(db, shift);
  const closing = await getClosing(db, shift.id);

  const [filtered] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n, COALESCE(SUM(cash_cents), 0) AS cash,
            COALESCE(SUM(transfer_cents), 0) AS transfer, COALESCE(SUM(total_cents), 0) AS total
       FROM sales WHERE shift_id = ? AND status = 'paid'${channelSql}`,
    params(),
  );

  const [byChannel] = await db.query<RowDataPacket[]>(
    `SELECT channel, COUNT(*) AS n, SUM(cash_cents) AS cash, SUM(transfer_cents) AS transfer, SUM(total_cents) AS total
       FROM sales WHERE shift_id = ? AND status = 'paid'${channelSql}
      GROUP BY channel ORDER BY total DESC`,
    params(),
  );

  const [byCategory] = await db.query<RowDataPacket[]>(
    `SELECT e.category, COALESCE(MAX(ec.name), e.category) AS category_name, e.payment_source,
            COUNT(*) AS n, SUM(e.amount_cents) AS total
       FROM expenses e LEFT JOIN expense_categories ec ON ec.id = e.category
      WHERE e.shift_id = ? AND e.status = 'active'
      GROUP BY e.category, e.payment_source ORDER BY total DESC`,
    [shift.id],
  );

  const [top] = await db.query<RowDataPacket[]>(
    `SELECT si.item_name, SUM(si.quantity) AS units, SUM(si.line_total_cents) AS total
       FROM sale_items AS si
       INNER JOIN sales AS s ON s.id = si.sale_id
      WHERE s.shift_id = ? AND s.status = 'paid'${channelSqlS}
      GROUP BY si.item_name
      ORDER BY units DESC, total DESC`,
    params(),
  );

  // Horas en Santo Domingo (UTC−4 fijo; no depende de las tablas de zonas de MySQL).
  const hourExpr = `HOUR(CONVERT_TZ(created_at, '+00:00', '${BUSINESS_UTC_OFFSET}'))`;
  const [salesByHour] = await db.query<RowDataPacket[]>(
    `SELECT ${hourExpr} AS h, SUM(total_cents) AS total
       FROM sales WHERE shift_id = ? AND status = 'paid'${channelSql}
      GROUP BY h ORDER BY h`,
    params(),
  );
  const [expensesByHour] = await db.query<RowDataPacket[]>(
    `SELECT ${hourExpr} AS h, SUM(amount_cents) AS total
       FROM expenses WHERE shift_id = ? AND status = 'active'
      GROUP BY h ORDER BY h`,
    [shift.id],
  );
  const hours = new Map<number, { hour: number; sales_cents: number; expenses_cents: number }>();
  const slot = (h: number) => {
    if (!hours.has(h)) hours.set(h, { hour: h, sales_cents: 0, expenses_cents: 0 });
    return hours.get(h)!;
  };
  for (const r of salesByHour) slot(num(r.h)).sales_cents = num(r.total);
  for (const r of expensesByHour) slot(num(r.h)).expenses_cents = num(r.total);

  const f = filtered[0];
  return {
    shift,
    channel,
    totals,
    filtered_sales: {
      count: num(f.n),
      cash_cents: num(f.cash),
      transfer_cents: num(f.transfer),
      total_cents: num(f.total),
    },
    closing,
    by_channel: byChannel.map((r) => ({
      channel: r.channel as Channel,
      count: num(r.n),
      cash_cents: num(r.cash),
      transfer_cents: num(r.transfer),
      total_cents: num(r.total),
    })),
    by_category: byCategory.map((r) => ({
      category: r.category,
      category_name: r.category_name,
      payment_source: r.payment_source as PaymentSource,
      count: num(r.n),
      total_cents: num(r.total),
    })),
    top_products: top.map((r) => ({ item_name: r.item_name, units: num(r.units), total_cents: num(r.total) })),
    hourly: [...hours.values()].sort((a, b) => a.hour - b.hour),
  };
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function parseChannel(value: string | null): Channel | null | undefined {
  if (value === null || value === "" || value === "all") return null;
  if (value === "counter" || value === "whatsapp" || value === "app") return value;
  return undefined;
}
