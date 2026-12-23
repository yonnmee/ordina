import type { InventoryItem, Order } from "./types";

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
