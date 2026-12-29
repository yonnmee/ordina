import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "./db";
import { computeProfit } from "./recipes";
import { schemaFeatures } from "./schema";
import { BUSINESS_UTC_OFFSET } from "./time";
import type { Channel, PaymentSource } from "./labels";
import type { PeriodTotals, RangeReport, Shift, ShiftClosing, ShiftReport, ShiftTotals } from "./types";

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

/** Todas las consultas de este archivo reciben el businessId de la sesión y lo ponen en cada WHERE. */
export async function getOpenShift(db: Queryable, businessId: string, { forUpdate = false } = {}): Promise<Shift | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${SHIFT_COLUMNS} FROM shifts WHERE business_id = ? AND status = 'open' ORDER BY opened_at DESC LIMIT 1${forUpdate ? " FOR UPDATE" : ""}`,
    [businessId],
  );
  return rows[0] ? toShift(rows[0]) : null;
}

export async function getShift(db: Queryable, businessId: string, id: string, { forUpdate = false } = {}): Promise<Shift | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${SHIFT_COLUMNS} FROM shifts WHERE id = ? AND business_id = ?${forUpdate ? " FOR UPDATE" : ""}`,
    [id, businessId],
  );
  return rows[0] ? toShift(rows[0]) : null;
}

/** El turno abierto si existe; si no, el último creado (igual que daily_report.sql). */
export async function getDefaultShift(db: Queryable, businessId: string): Promise<Shift | null> {
  const open = await getOpenShift(db, businessId);
  if (open) return open;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${SHIFT_COLUMNS} FROM shifts WHERE business_id = ? ORDER BY opened_at DESC LIMIT 1`,
    [businessId],
  );
  return rows[0] ? toShift(rows[0]) : null;
}

export async function listShifts(db: Queryable, businessId: string, limit = 60): Promise<Shift[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${SHIFT_COLUMNS} FROM shifts WHERE business_id = ? ORDER BY opened_at DESC LIMIT ?`,
    [businessId, limit],
  );
  return rows.map(toShift);
}

/** Turnos con fecha de negocio entre las dos fechas (incluidas), del más viejo al más nuevo. */
async function listShiftsInRange(db: Queryable, businessId: string, from: string, to: string): Promise<Shift[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ${SHIFT_COLUMNS} FROM shifts WHERE business_id = ? AND business_date BETWEEN ? AND ? ORDER BY business_date, opened_at`,
    [businessId, from, to],
  );
  return rows.map(toShift);
}

/**
 * Cuadre de cada turno (en el mismo orden), con las mismas reglas que db/queries/daily_report.sql:
 * solo ventas 'paid', gastos 'active' y abonos sin anular. La parte de una venta que ya entró como abono no vuelve a sumar a la caja.
 */
async function computeTotals(db: Queryable, businessId: string, shifts: Shift[]): Promise<ShiftTotals[]> {
  const ids = shifts.map((s) => s.id);
  const salesQuery = db.query<RowDataPacket[]>(
    `SELECT shift_id, COUNT(*) AS n, SUM(cash_cents - prepaid_cash_cents) AS cash, SUM(transfer_cents - prepaid_transfer_cents) AS transfer,
            SUM(prepaid_cash_cents + prepaid_transfer_cents) AS prepaid, SUM(total_cents) AS total
       FROM sales WHERE business_id = ? AND shift_id IN (?) AND status = 'paid' GROUP BY shift_id`,
    [businessId, ids],
  );
  const expenseQuery = db.query<RowDataPacket[]>(
    `SELECT shift_id,
            SUM(CASE WHEN payment_source = 'cash_drawer' THEN amount_cents ELSE 0 END) AS cash,
            SUM(CASE WHEN payment_source = 'transfer' THEN amount_cents ELSE 0 END) AS transfer,
            SUM(amount_cents) AS total
       FROM expenses WHERE business_id = ? AND shift_id IN (?) AND status = 'active' GROUP BY shift_id`,
    [businessId, ids],
  );
  // Lo recibido como abono cuenta en el turno en que entró; lo devuelto, en el turno en que salió.
  const depositQuery = db.query<RowDataPacket[]>(
    `SELECT shift_id,
            SUM(CASE WHEN method = 'efectivo' THEN IF(kind = 'refund', -amount_cents, amount_cents) ELSE 0 END) AS cash,
            SUM(CASE WHEN method <> 'efectivo' THEN IF(kind = 'refund', -amount_cents, amount_cents) ELSE 0 END) AS transfer
       FROM order_deposits WHERE business_id = ? AND shift_id IN (?) AND status <> 'voided' GROUP BY shift_id`,
    [businessId, ids],
  );
  const [[salesRows], [expenseRows], [depositRows]] = await Promise.all([salesQuery, expenseQuery, depositQuery]);
  const sales = new Map(salesRows.map((r) => [r.shift_id, r]));
  const expenses = new Map(expenseRows.map((r) => [r.shift_id, r]));
  const deposits = new Map(depositRows.map((r) => [r.shift_id, r]));
  return shifts.map((shift) => {
    const deposits_cash_cents = num(deposits.get(shift.id)?.cash);
    const s = sales.get(shift.id);
    const e = expenses.get(shift.id);
    const sales_cash_cents = num(s?.cash);
    const sales_total_cents = num(s?.total);
    const expenses_cash_cents = num(e?.cash);
    const expenses_total_cents = num(e?.total);
    return {
      opening_cash_cents: shift.opening_cash_cents,
      sales_cash_cents,
      sales_transfer_cents: num(s?.transfer),
      sales_prepaid_cents: num(s?.prepaid),
      sales_total_cents,
      sales_count: num(s?.n),
      deposits_cash_cents,
      deposits_transfer_cents: num(deposits.get(shift.id)?.transfer),
      expenses_cash_cents,
      expenses_transfer_cents: num(e?.transfer),
      expenses_total_cents,
      expected_cash_cents: shift.opening_cash_cents + sales_cash_cents + deposits_cash_cents - expenses_cash_cents,
      net_balance_cents: sales_total_cents - expenses_total_cents,
    };
  });
}

export async function computeShiftTotals(db: Queryable, businessId: string, shift: Shift): Promise<ShiftTotals> {
  return (await computeTotals(db, businessId, [shift]))[0];
}

export async function getClosing(db: Queryable, businessId: string, shiftId: string): Promise<ShiftClosing | null> {
  return (await listClosings(db, businessId, [shiftId]))[0] ?? null;
}

async function listClosings(db: Queryable, businessId: string, shiftIds: string[]): Promise<ShiftClosing[]> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT * FROM shift_closings WHERE business_id = ? AND shift_id IN (?)`, [businessId, shiftIds]);
  return rows.map(toClosing);
}

function toClosing(r: RowDataPacket): ShiftClosing {
  return {
    id: r.id,
    shift_id: r.shift_id,
    closed_by: r.closed_by,
    closed_at: iso(r.closed_at),
    sales_cash_cents: num(r.sales_cash_cents),
    sales_transfer_cents: num(r.sales_transfer_cents),
    deposits_cash_cents: num(r.deposits_cash_cents),
    deposits_transfer_cents: num(r.deposits_transfer_cents),
    expenses_cash_cents: num(r.expenses_cash_cents),
    expenses_transfer_cents: num(r.expenses_transfer_cents),
    expected_cash_cents: num(r.expected_cash_cents),
    counted_cash_cents: num(r.counted_cash_cents),
    difference_cents: num(r.difference_cents),
    closing_note: r.closing_note ?? null,
  };
}

/** Reporte de un turno elegido, con filtro de canal opcional para las ventas. */
export async function buildReport(db: Queryable, businessId: string, shift: Shift, channel: Channel | null): Promise<ShiftReport> {
  const [totals, closing, data, profit] = await Promise.all([
    computeShiftTotals(db, businessId, shift),
    getClosing(db, businessId, shift.id),
    buildReportData(db, businessId, [shift.id], channel),
    computeProfit(db, businessId, [shift.id]),
  ]);
  return { kind: "shift", shift, totals, closing, profit: profit?.(totals) ?? null, ...data };
}

/** Reporte con la suma de todos los turnos de un rango de fechas; null si no hay turnos en esas fechas. */
export async function buildRangeReport(db: Queryable, businessId: string, from: string, to: string, channel: Channel | null): Promise<RangeReport | null> {
  const shifts = await listShiftsInRange(db, businessId, from, to);
  if (shifts.length === 0) return null;
  const ids = shifts.map((s) => s.id);
  const [totals, closingRows, [salesByShift], data, profit] = await Promise.all([
    computeTotals(db, businessId, shifts),
    listClosings(db, businessId, ids),
    db.query<RowDataPacket[]>(
      `SELECT shift_id, SUM(total_cents) AS total
         FROM sales WHERE business_id = ? AND shift_id IN (?) AND status = 'paid'${channel ? " AND channel = ?" : ""}
        GROUP BY shift_id`,
      channel ? [businessId, ids, channel] : [businessId, ids],
    ),
    buildReportData(db, businessId, ids, channel),
    computeProfit(db, businessId, ids),
  ]);
  const closings = new Map(closingRows.map((c) => [c.shift_id, c]));
  const filteredSales = new Map(salesByShift.map((r) => [r.shift_id, num(r.total)]));

  const days = new Map<string, RangeReport["daily"][number]>();
  shifts.forEach((shift, i) => {
    const day = days.get(shift.business_date) ?? { date: shift.business_date, sales_cents: 0, expenses_cents: 0 };
    day.sales_cents += filteredSales.get(shift.id) ?? 0;
    day.expenses_cents += totals[i].expenses_total_cents;
    days.set(shift.business_date, day);
  });
  const sum = (key: keyof PeriodTotals) => totals.reduce((acc, t) => acc + t[key], 0);

  return {
    kind: "range",
    from,
    to,
    totals: {
      sales_cash_cents: sum("sales_cash_cents"),
      sales_transfer_cents: sum("sales_transfer_cents"),
      sales_prepaid_cents: sum("sales_prepaid_cents"),
      sales_total_cents: sum("sales_total_cents"),
      sales_count: sum("sales_count"),
      deposits_cash_cents: sum("deposits_cash_cents"),
      deposits_transfer_cents: sum("deposits_transfer_cents"),
      expenses_cash_cents: sum("expenses_cash_cents"),
      expenses_transfer_cents: sum("expenses_transfer_cents"),
      expenses_total_cents: sum("expenses_total_cents"),
      net_balance_cents: sum("net_balance_cents"),
    },
    profit: profit?.({ sales_total_cents: sum("sales_total_cents"), expenses_total_cents: sum("expenses_total_cents") }) ?? null,
    shifts: shifts.map((shift, i) => ({ ...shift, totals: totals[i], closing: closings.get(shift.id) ?? null })),
    daily: [...days.values()],
    ...data,
  };
}

/**
 * Ventas, gastos, productos y horas sumados de los turnos dados. Las consultas salen a la vez (el pool usa varias
 * conexiones): una detrás de otra, cada una sumaría la demora de red entre la app y la base.
 */
async function buildReportData(db: Queryable, businessId: string, shiftIds: string[], channel: Channel | null) {
  const channelSql = channel ? " AND channel = ?" : "";
  const channelSqlS = channel ? " AND s.channel = ?" : "";
  const params = () => [businessId, shiftIds, ...(channel ? [channel] : [])];

  const filteredQuery = db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n, COALESCE(SUM(cash_cents - prepaid_cash_cents), 0) AS cash,
            COALESCE(SUM(transfer_cents - prepaid_transfer_cents), 0) AS transfer, COALESCE(SUM(total_cents), 0) AS total
       FROM sales WHERE business_id = ? AND shift_id IN (?) AND status = 'paid'${channelSql}`,
    params(),
  );

  const byChannelQuery = db.query<RowDataPacket[]>(
    `SELECT channel, COUNT(*) AS n, SUM(cash_cents - prepaid_cash_cents) AS cash, SUM(transfer_cents - prepaid_transfer_cents) AS transfer,
            SUM(prepaid_cash_cents + prepaid_transfer_cents) AS prepaid, SUM(total_cents) AS total
       FROM sales WHERE business_id = ? AND shift_id IN (?) AND status = 'paid'${channelSql}
      GROUP BY channel ORDER BY total DESC`,
    params(),
  );

  const byCategoryQuery = db.query<RowDataPacket[]>(
    `SELECT e.category, COALESCE(MAX(ec.name), e.category) AS category_name, e.payment_source,
            COUNT(*) AS n, SUM(e.amount_cents) AS total
       FROM expenses e LEFT JOIN expense_categories ec ON ec.id = e.category AND ec.business_id = e.business_id
      WHERE e.business_id = ? AND e.shift_id IN (?) AND e.status = 'active'
      GROUP BY e.category, e.payment_source ORDER BY total DESC`,
    [businessId, shiftIds],
  );

  const topQuery = db.query<RowDataPacket[]>(
    `SELECT si.item_name, SUM(si.quantity) AS units, SUM(si.line_total_cents) AS total
       FROM sale_items AS si
       INNER JOIN sales AS s ON s.id = si.sale_id
      WHERE s.business_id = ? AND s.shift_id IN (?) AND s.status = 'paid'${channelSqlS}
      GROUP BY si.item_name
      ORDER BY units DESC, total DESC`,
    params(),
  );

  // Clientes de las ventas de VENTA (010). Las ventas de pedidos no llevan cliente: ese sale de orders.
  const customersQuery = schemaFeatures().salesCustomer
    ? db.query<RowDataPacket[]>(
        `SELECT customer_name, SUM(total_cents) AS total
           FROM sales WHERE business_id = ? AND shift_id IN (?) AND status = 'paid' AND customer_name IS NOT NULL${channelSql}
          GROUP BY customer_name ORDER BY total DESC`,
        params(),
      )
    : Promise.resolve([[] as RowDataPacket[]] as const);

  // Horas en Santo Domingo (UTC−4 fijo; no depende de las tablas de zonas de MySQL).
  const hourExpr = `HOUR(CONVERT_TZ(created_at, '+00:00', '${BUSINESS_UTC_OFFSET}'))`;
  const salesByHourQuery = db.query<RowDataPacket[]>(
    `SELECT ${hourExpr} AS h, SUM(total_cents) AS total
       FROM sales WHERE business_id = ? AND shift_id IN (?) AND status = 'paid'${channelSql}
      GROUP BY h ORDER BY h`,
    params(),
  );
  const expensesByHourQuery = db.query<RowDataPacket[]>(
    `SELECT ${hourExpr} AS h, SUM(amount_cents) AS total
       FROM expenses WHERE business_id = ? AND shift_id IN (?) AND status = 'active'
      GROUP BY h ORDER BY h`,
    [businessId, shiftIds],
  );
  const [[filtered], [byChannel], [byCategory], [top], [customers], [salesByHour], [expensesByHour]] = await Promise.all([
    filteredQuery,
    byChannelQuery,
    byCategoryQuery,
    topQuery,
    customersQuery,
    salesByHourQuery,
    expensesByHourQuery,
  ]);
  const hours = new Map<number, { hour: number; sales_cents: number; expenses_cents: number }>();
  const slot = (h: number) => {
    if (!hours.has(h)) hours.set(h, { hour: h, sales_cents: 0, expenses_cents: 0 });
    return hours.get(h)!;
  };
  for (const r of salesByHour) slot(num(r.h)).sales_cents = num(r.total);
  for (const r of expensesByHour) slot(num(r.h)).expenses_cents = num(r.total);

  const f = filtered[0];
  return {
    channel,
    filtered_sales: {
      count: num(f.n),
      cash_cents: num(f.cash),
      transfer_cents: num(f.transfer),
      total_cents: num(f.total),
    },
    by_channel: byChannel.map((r) => ({
      channel: r.channel as Channel,
      count: num(r.n),
      cash_cents: num(r.cash),
      transfer_cents: num(r.transfer),
      prepaid_cents: num(r.prepaid),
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
    top_customers: customers.map((r) => ({ name: String(r.customer_name), total_cents: num(r.total) })),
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
