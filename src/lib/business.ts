import { businessDateToday, businessHour } from "./time.ts";
import type { InventoryItem, Order, RangeReport } from "./types";

/** Lo que falta por cobrar de un pedido (total menos abono), o 0 si ya se pagó o se canceló. */
export function orderBalance(o: Pick<Order, "status" | "paid" | "total_cents" | "deposit_cents">): number {
  return o.status === "cancelled" || o.paid ? 0 : Math.max(0, o.total_cents - o.deposit_cents);
}

/** Vencido: ya se entregó, o pasó su hora de entrega, y sigue sin pagarse. */
export function isOverdue(o: Pick<Order, "status" | "paid" | "total_cents" | "deposit_cents" | "scheduled_for">, now: number): boolean {
  return orderBalance(o) > 0 && (o.status === "delivered" || (o.scheduled_for !== null && Date.parse(o.scheduled_for) < now));
}

/** Insumo activo en su mínimo o por debajo. */
export function isLow(item: InventoryItem) {
  return item.status === "active" && item.min_stock_qty > 0 && item.stock_qty <= item.min_stock_qty;
}

export type Period = "today" | "7d" | "month" | "30d";
export const PERIODS: { value: Period; label: string }[] = [
  { value: "today", label: "Hoy" },
  { value: "7d", label: "Últimos 7 días" },
  { value: "month", label: "Este mes" },
  { value: "30d", label: "Últimos 30 días" },
];

/** Fechas de negocio (YYYY-MM-DD) de un período que termina hoy. */
export function periodRange(period: Period, today: string): { from: string; to: string } {
  const back = (days: number) => new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
  const from = period === "today" ? today : period === "7d" ? back(6) : period === "30d" ? back(29) : `${today.slice(0, 8)}01`;
  return { from, to: today };
}

/** Período anterior comparable (mismos días), o null en "Hoy": el día aún no termina. */
export function previousRange(period: Period, today: string): { from: string; to: string } | null {
  if (period === "today") return null;
  if (period === "month") {
    const [y, m, d] = today.split("-").map(Number);
    const lastDay = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
    const month = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 8);
    return { from: `${month}01`, to: `${month}${String(Math.min(d, lastDay)).padStart(2, "0")}` };
  }
  const days = period === "7d" ? 7 : 30;
  const back = (n: number) => new Date(Date.parse(today) - n * 86_400_000).toISOString().slice(0, 10);
  return { from: back(days * 2 - 1), to: back(days) };
}

/** Cambio en % contra el período anterior, o null si no hay con qué comparar. */
export function trendPercent(current: number, previous: number | null | undefined): number | null {
  return previous && previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;
}

/** Fecha de negocio en que se tomó el pedido. */
export const orderDate = (o: Pick<Order, "created_at">) => businessDateToday(new Date(o.created_at));

/** Clientes de los pedidos no cancelados, del que más pidió al que menos. El mismo teléfono es el mismo cliente. */
export function customerTotals(orders: Pick<Order, "status" | "customer_name" | "customer_phone" | "total_cents">[]): { name: string; total_cents: number }[] {
  const byCustomer = new Map<string, { name: string; total_cents: number }>();
  for (const o of orders) {
    if (o.status === "cancelled") continue;
    const digits = (o.customer_phone ?? "").replace(/\D/g, "").slice(-10);
    const key = digits.length >= 7 ? digits : o.customer_name.trim().toLowerCase();
    const row = byCustomer.get(key) ?? { name: o.customer_name.trim(), total_cents: 0 };
    row.total_cents += o.total_cents;
    byCustomer.set(key, row);
  }
  return [...byCustomer.values()].sort((a, b) => b.total_cents - a.total_cents);
}

/**
 * Suma a los mejores clientes de los pedidos los de las ventas de VENTA (Mostrador exige el nombre).
 * Las ventas no tienen teléfono: se unen por nombre, sin importar mayúsculas ni espacios.
 */
export function withSalesCustomers(
  fromOrders: { name: string; total_cents: number }[],
  fromSales: { name: string; total_cents: number }[],
): { name: string; total_cents: number }[] {
  const rows = fromOrders.map((r) => ({ ...r }));
  const byName = new Map<string, { name: string; total_cents: number }>();
  for (const r of rows) {
    const key = r.name.trim().replace(/\s+/g, " ").toLowerCase();
    if (!byName.has(key)) byName.set(key, r);
  }
  for (const s of fromSales) {
    const name = s.name.trim().replace(/\s+/g, " ");
    if (!name) continue;
    const key = name.toLowerCase();
    const row = byName.get(key);
    if (row) row.total_cents += s.total_cents;
    else {
      const added = { name, total_cents: s.total_cents };
      rows.push(added);
      byName.set(key, added);
    }
  }
  return rows.sort((a, b) => b.total_cents - a.total_cents);
}

type Balance = Pick<Order, "status" | "paid" | "total_cents" | "deposit_cents" | "created_at">;

/** Ventas "causadas": a lo cobrado se suma lo que falta por cobrar de los pedidos, en la fecha en que se tomaron. */
export function accruedDaily(daily: RangeReport["daily"], orders: Balance[], from: string, to: string): RangeReport["daily"] {
  const byDate = new Map(daily.map((d) => [d.date, { ...d }]));
  for (const o of orders) {
    const date = orderDate(o);
    if (orderBalance(o) === 0 || date < from || date > to) continue;
    const day = byDate.get(date) ?? { date, sales_cents: 0, expenses_cents: 0 };
    day.sales_cents += orderBalance(o);
    byDate.set(date, day);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Igual que `accruedDaily`, por hora, para un solo día. */
export function accruedHourly(hourly: RangeReport["hourly"], orders: Balance[], date: string): RangeReport["hourly"] {
  const byHour = new Map(hourly.map((h) => [h.hour, { ...h }]));
  for (const o of orders) {
    if (orderBalance(o) === 0 || orderDate(o) !== date) continue;
    const hour = businessHour(o.created_at);
    const slot = byHour.get(hour) ?? { hour, sales_cents: 0, expenses_cents: 0 };
    slot.sales_cents += orderBalance(o);
    byHour.set(hour, slot);
  }
  return [...byHour.values()].sort((a, b) => a.hour - b.hour);
}

/** Saldo por cobrar de un mes, dividido por antigüedad: hasta 30 días, 31 a 60 y más de 60. */
export type ReceivableMonth = { month: string; older: boolean; ages: [number, number, number] };

/**
 * Lo que hoy falta por cobrar, según el mes de entrega (o el del pedido, si no tiene entrega).
 * Lo de antes del primer mes se suma en una columna aparte (`older`), solo si existe.
 */
export function receivablesByMonth(orders: (Balance & Pick<Order, "scheduled_for">)[], today: string, months = 6): ReceivableMonth[] {
  const [y, m] = today.split("-").map(Number);
  const rows: ReceivableMonth[] = Array.from({ length: months }, (_, i) => ({
    month: new Date(Date.UTC(y, m - months + i, 1)).toISOString().slice(0, 7),
    older: false,
    ages: [0, 0, 0],
  }));
  const older: ReceivableMonth = { month: "", older: true, ages: [0, 0, 0] };
  for (const o of orders) {
    const balance = orderBalance(o);
    if (balance === 0) continue;
    const due = businessDateToday(new Date(o.scheduled_for ?? o.created_at));
    const date = due > today ? today : due; // una entrega futura todavía no tiene antigüedad
    const days = (Date.parse(today) - Date.parse(date)) / 86_400_000;
    const row = rows.find((r) => r.month === date.slice(0, 7)) ?? older;
    row.ages[days <= 30 ? 0 : days <= 60 ? 1 : 2] += balance;
  }
  return older.ages.some((c) => c > 0) ? [older, ...rows] : rows;
}
