"use client";

import { useState } from "react";
import { isOverdue, orderBalance, periodRange, previousRange, trendPercent } from "@/lib/business";
import { formatRD, getCurrencySymbol } from "@/lib/money";
import { businessDateToday, datesInRange, formatDateTime, formatShortDate, formatTime } from "@/lib/time";
import type { Order, RangeReport } from "@/lib/types";
import { useBusiness } from "../business-context";
import { useRollingNumber } from "../motion";
import { useShift } from "../shift-context";
import { Alert, Card, cx, Kpi } from "../ui";
import { useApi } from "../use-api";
import { SectionTitle } from "./section";

type ReportData = { report: RangeReport | null };

/** Reporte de unas fechas. `known` en false: todavía no llega o falló, y se muestra "—". */
function useRange(from: string, to: string, reloadKey?: string) {
  const { data, error } = useApi<ReportData>(`/api/reports?from=${from}&to=${to}`, { reloadKey });
  return { report: data?.report ?? null, known: !!data && !error, error };
}

/** "Vendido hoy" y, debajo, las cifras secundarias: Cuentas por cobrar y Utilidades. */
export function LiveSection() {
  const { data, error } = useApi<{ orders: Order[] }>("/api/orders");
  return (
    <section aria-label="En vivo" className="flex flex-col gap-3">
      <SoldCard />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <OwedKpi orders={data?.orders ?? null} failed={!!error} />
        <ProfitKpi />
      </div>
    </section>
  );
}

/** La cifra principal de Inicio: grande y fina, con el símbolo de la moneda pequeño y gris al lado. */
function HeroAmount({ cents }: { cents: number | null }) {
  const shown = useRollingNumber(cents);
  const symbol = getCurrencySymbol();
  if (cents === null) return <span className="text-hero font-light text-pos-muted">—</span>;
  const text = formatRD(shown ?? 0);
  const negative = text.startsWith("−");
  const digits = text.slice((negative ? 1 : 0) + symbol.length + 1);
  const [whole, decimals] = digits.split(".");
  return (
    <span className="flex min-w-0 items-baseline gap-2 whitespace-nowrap tabular-nums">
      <span className="text-heading font-normal text-pos-muted">{symbol}</span>
      <span className="text-[length:min(var(--text-hero),13cqi)] leading-none font-light tracking-[-0.03em] text-pos-ink">
        {negative && "−"}
        {whole}
        <span className="text-heading font-normal text-pos-muted">.{decimals}</span>
      </span>
    </span>
  );
}

const VIEWS = [
  { value: "today", label: "Hoy", title: "Vendido hoy" },
  { value: "week", label: "Semana", title: "Vendido en 7 días" },
  { value: "month", label: "Mes", title: "Vendido este mes" },
] as const;

/**
 * "Vendido hoy": lo primero que se ve en Inicio. Hoy, los últimos 7 días o el mes; para ver un día concreto basta tocar su
 * barra. Las barras son los últimos 7 días, o los días del mes con "Mes".
 */
function SoldCard() {
  const [view, setView] = useState<string>("today"); // una de VIEWS, o la fecha del día tocado en la gráfica
  const [span, setSpan] = useState<"week" | "month">("week"); // qué días muestran las barras
  const { shift } = useShift();
  const today = businessDateToday();
  const week = periodRange("7d", today).from;
  const month = periodRange("month", today).from;
  // Un solo reporte que cubre la semana y el mes (el 1 del mes la semana empieza el mes anterior).
  const { report, known, error } = useRange(week < month ? week : month, today, shift?.id);
  const salesOn = (date: string) => report?.daily.find((d) => d.date === date)?.sales_cents ?? 0;
  const countIn = (from: string) => report?.shifts.filter((s) => s.business_date >= from).reduce((sum, s) => sum + s.totals.sales_count, 0) ?? 0;

  const days = datesInRange(span === "month" ? month : week, today);
  const perDay = days.map(salesOn);
  const max = Math.max(1, ...perDay);
  const sumFrom = (from: string) => datesInRange(from, today).reduce((sum, d) => sum + salesOn(d), 0);

  const range = view === "week" ? week : view === "month" ? month : null;
  const date = view === "today" ? today : view;
  const cents = range ? sumFrom(range) : salesOn(date);
  const count = range ? countIn(range) : (report?.shifts.filter((s) => s.business_date === date).reduce((sum, s) => sum + s.totals.sales_count, 0) ?? 0);
  // Un turno que quedó abierto de otro día lleva la fecha, para que no parezca de hoy.
  const since = shift && (shift.business_date === today ? formatTime(shift.opened_at) : formatDateTime(shift.opened_at));
  const title = VIEWS.find((v) => v.value === view)?.title ?? `Vendido el ${formatShortDate(date)}`;
  const many = days.length > 7;

  function choose(value: (typeof VIEWS)[number]["value"]) {
    setView(value);
    setSpan(value === "month" ? "month" : "week");
  }

  return (
    <Card className="ambient-glow flex min-w-0 flex-col gap-4 p-4 sm:gap-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SectionTitle live>{title}</SectionTitle>
        <div role="radiogroup" aria-label="Qué días ver" className="flex w-fit gap-1 rounded-full border border-pos-edge bg-pos-soft p-1">
          {VIEWS.map((v) => (
            <button
              key={v.value}
              type="button"
              role="radio"
              aria-checked={view === v.value}
              onClick={() => choose(v.value)}
              className={cx("h-10 min-w-16 rounded-full px-4 text-label font-semibold transition-colors", view === v.value ? "bg-pos-card text-pos-ink shadow-card" : "text-pos-slate hover:text-pos-ink")}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        {/* @container: un monto de millones se achica para caber en el teléfono, sin salirse. */}
        <div className="@container min-w-0 flex-1 basis-72">
          <p>
            <HeroAmount cents={known ? cents : null} />
          </p>
          <p className="mt-2 text-body text-pos-slate tabular-nums">
            {known ? `${count} ${count === 1 ? "venta" : "ventas"}` : "—"} · {since ? `caja abierta desde ${since}` : "sin turno abierto"}
          </p>
        </div>
        {/* Cada barra es un día: al tocarla se ve lo vendido ese día. */}
        <div
          role="group"
          aria-label={span === "month" ? "Ventas de cada día del mes" : "Ventas de los últimos 7 días"}
          className={cx("flex h-24 w-full shrink-0 justify-end", many ? "max-w-80 gap-1" : "max-w-64 gap-2")}
        >
          {days.map((d, i) => {
            const lit = view === "week" || view === "month" || d === date;
            return (
              <button
                key={d}
                type="button"
                disabled={!known}
                aria-pressed={view === d || (view === "today" && d === today)}
                aria-label={`${formatShortDate(d)}: ${known ? formatRD(perDay[i]) : "sin datos"}`}
                title={known ? `${formatShortDate(d)}: ${formatRD(perDay[i])}` : undefined}
                onClick={() => setView(d === today ? "today" : d)}
                className="group flex max-w-8 min-w-0 flex-1 items-end rounded-md"
              >
                <span
                  className={cx("min-h-1 w-full transition-[height,background-color] duration-500 ease-out", many ? "rounded-t-sm" : "rounded-t-md", lit ? "bg-pos-cyan" : "bg-pos-field group-enabled:group-hover:bg-pos-cyan/50")}
                  style={{ height: `${known ? (perDay[i] / max) * 100 : 0}%` }}
                />
              </button>
            );
          })}
        </div>
      </div>
      {error && <Alert tone="error">No se pudieron cargar las ventas.</Alert>}
    </Card>
  );
}

/** Lo que te deben los clientes por pedidos con saldo (antes "Te deben"). */
function OwedKpi({ orders, failed }: { orders: Order[] | null; failed: boolean }) {
  const owed = orders?.reduce((sum, o) => sum + orderBalance(o), 0);
  const overdue = orders?.filter((o) => isOverdue(o, Date.now())).length;
  const shown = useRollingNumber(owed ?? null);
  return (
    <Kpi
      compact
      href="/pedidos"
      label="Cuentas por cobrar"
      value={owed === undefined ? "—" : formatRD(shown ?? 0)}
      sub={overdue === undefined ? (failed ? "No se pudo cargar." : "Cargando…") : overdue === 0 ? "Sin pedidos vencidos" : `${overdue} ${overdue === 1 ? "pedido vencido" : "pedidos vencidos"}`}
    />
  );
}

/**
 * Utilidades del mes, frente a los mismos días del mes pasado. Con el costo de cada producto (AJUSTES): ventas menos el
 * costo de lo vendido y los gastos (sin las compras de insumos); sin él, ventas menos gastos. Si a algún producto vendido le
 * falta el costo, se muestra el balance, como en "Más detalles".
 */
function ProfitKpi() {
  const { shift } = useShift();
  const { productCosts } = useBusiness();
  const today = businessDateToday();
  const range = periodRange("month", today);
  const before = previousRange("month", today)!;
  const current = useRange(range.from, range.to, shift?.id);
  const previous = useRange(before.from, before.to);
  const t = current.report?.totals;
  const profit = current.report?.profit?.complete ? current.report.profit : null;
  const previousProfit = previous.report?.profit?.complete ? previous.report.profit : null;
  const uncosted = current.report?.profit?.missing_products.length ?? 0;
  const cents = profit ? profit.profit_cents : current.known ? (t?.net_balance_cents ?? 0) : null;
  const shown = useRollingNumber(cents);
  const value = cents === null ? "—" : formatRD(shown ?? 0);
  if (current.error) return <Alert tone="error">{current.error}</Alert>;
  if (profit)
    return <Kpi compact href="/reporte" label="Utilidades" value={value} sub="Este mes" trend={trendPercent(profit.profit_cents, previousProfit?.profit_cents)} />;
  return (
    <Kpi
      compact
      href={uncosted > 0 ? "/catalogo" : "/reporte"}
      label={productCosts ? "Balance" : "Utilidades"}
      value={value}
      sub={uncosted > 0 ? `Falta el costo de ${uncosted} ${uncosted === 1 ? "producto" : "productos"}` : productCosts ? "Este mes" : "Ventas menos gastos · este mes"}
      trend={t ? trendPercent(t.net_balance_cents, previous.report?.totals.net_balance_cents) : null}
    />
  );
}
