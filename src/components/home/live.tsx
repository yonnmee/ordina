"use client";

import Link from "next/link";
import { useState } from "react";
import { isOverdue, orderBalance, periodRange, previousRange, trendPercent } from "@/lib/business";
import { formatRD, getCurrencySymbol } from "@/lib/money";
import { businessDateToday, datesInRange, formatDateTime, formatShortDate, formatTime } from "@/lib/time";
import type { Order, RangeReport } from "@/lib/types";
import { useRollingNumber } from "../motion";
import { useShift } from "../shift-context";
import { Alert, Amount, Card, cx, Trend } from "../ui";
import { useApi } from "../use-api";
import { SectionTitle } from "./section";

type ReportData = { report: RangeReport | null };

/** Reporte de unas fechas. `known` en false: todavía no llega o falló, y se muestra "—". */
function useRange(from: string, to: string, reloadKey?: string) {
  const { data, error } = useApi<ReportData>(`/api/reports?from=${from}&to=${to}`, { reloadKey });
  return { report: data?.report ?? null, known: !!data && !error, error };
}

export function LiveSection() {
  const { data, error } = useApi<{ orders: Order[] }>("/api/orders");
  return (
    <section aria-label="En vivo" className="flex flex-col gap-4">
      <SoldCard />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <MonthCard />
        <OwedCard orders={data?.orders ?? null} failed={!!error} />
      </div>
    </section>
  );
}

/** Monto que corre hasta la cifra nueva; "—" si no se sabe. */
function RollingAmount({ cents }: { cents: number | null }) {
  const shown = useRollingNumber(cents);
  return <Amount value={cents === null ? "—" : formatRD(shown ?? 0)} />;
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
  { value: "yesterday", label: "Ayer", title: "Vendido ayer" },
  { value: "week", label: "7 días", title: "Vendido en 7 días" },
] as const;

/** "Vendido hoy": lo primero que se ve en Inicio. Un solo bloque fuerte por pantalla, con luz suave detrás en vez de degradado. */
function SoldCard() {
  const [view, setView] = useState<string>("today"); // una de VIEWS, o la fecha del día tocado en la gráfica
  const { shift } = useShift();
  const today = businessDateToday();
  const { from } = periodRange("7d", today);
  const { report, known, error } = useRange(from, today, shift?.id);
  const days = datesInRange(from, today);
  const perDay = days.map((date) => report?.daily.find((d) => d.date === date)?.sales_cents ?? 0);
  const max = Math.max(1, ...perDay);

  const yesterday = days[days.length - 2];
  const date = view === "today" ? today : view === "yesterday" ? yesterday : view;
  const cents = view === "week" ? (report?.totals.sales_total_cents ?? 0) : perDay[days.indexOf(date)];
  const count = view === "week" ? (report?.totals.sales_count ?? 0) : (report?.shifts.filter((s) => s.business_date === date).reduce((sum, s) => sum + s.totals.sales_count, 0) ?? 0);
  // Un turno que quedó abierto de otro día lleva la fecha, para que no parezca de hoy.
  const since = shift && (shift.business_date === today ? formatTime(shift.opened_at) : formatDateTime(shift.opened_at));
  const title = VIEWS.find((v) => v.value === view)?.title ?? `Vendido el ${formatShortDate(date)}`;

  return (
    <Card className="ambient-glow flex min-w-0 flex-col gap-6 p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <SectionTitle live>{title}</SectionTitle>
        <div role="radiogroup" aria-label="Qué días ver" className="flex w-fit gap-1 rounded-full border border-pos-edge bg-pos-soft p-1">
          {VIEWS.map((v) => (
            <button
              key={v.value}
              type="button"
              role="radio"
              aria-checked={view === v.value}
              onClick={() => setView(v.value)}
              className={cx("h-10 min-w-16 rounded-full px-4 text-label font-semibold transition-colors", view === v.value ? "bg-pos-card text-pos-ink shadow-card" : "text-pos-slate hover:text-pos-ink")}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-6">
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
        <div role="group" aria-label="Ventas de los últimos 7 días" className="flex h-24 w-full max-w-64 shrink-0 gap-2">
          {days.map((d, i) => {
            const lit = view === "week" || d === date;
            return (
              <button
                key={d}
                type="button"
                disabled={!known}
                aria-pressed={lit}
                aria-label={`${formatShortDate(d)}: ${known ? formatRD(perDay[i]) : "sin datos"}`}
                title={known ? `${formatShortDate(d)}: ${formatRD(perDay[i])}` : undefined}
                onClick={() => setView(d === today ? "today" : d === yesterday ? "yesterday" : d)}
                className="group flex min-w-0 flex-1 items-end rounded-md"
              >
                <span
                  className={cx("min-h-1 w-full rounded-t-md transition-[height,background-color] duration-500 ease-out", lit ? "bg-pos-cyan" : "bg-pos-field group-enabled:group-hover:bg-pos-cyan/50")}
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

/** Lo vendido este mes contra los mismos días del mes pasado. */
function MonthCard() {
  const { shift } = useShift();
  const today = businessDateToday();
  const range = periodRange("month", today);
  const before = previousRange("month", today)!;
  const current = useRange(range.from, range.to, shift?.id);
  const previous = useRange(before.from, before.to);
  const now = current.known ? (current.report?.totals.sales_total_cents ?? 0) : null;
  const past = previous.known ? (previous.report?.totals.sales_total_cents ?? 0) : null;
  const max = Math.max(1, now ?? 0, past ?? 0);
  const trend = now === null ? null : trendPercent(now, past);
  return (
    <Card className="flex min-w-0 flex-col gap-2 p-6">
      <h3 className="text-label font-semibold text-pos-slate">Vendido este mes</h3>
      <p>
        <span className="block text-heading font-semibold">
          <RollingAmount cents={now} />
        </span>
      </p>
      {trend !== null && (
        <p className="flex">
          <Trend value={trend} />
        </p>
      )}
      <div aria-hidden className="flex flex-col gap-1">
        <span className="h-1.5 rounded-full bg-pos-brand transition-[width] duration-500 ease-out" style={{ width: `${((now ?? 0) / max) * 100}%` }} />
        <span className="h-1.5 rounded-full bg-pos-field transition-[width] duration-500 ease-out" style={{ width: `${((past ?? 0) / max) * 100}%` }} />
      </div>
      <p className="text-label text-pos-slate">
        Mes pasado a esta fecha
        <span className="block font-semibold tabular-nums">{past === null ? "—" : formatRD(past)}</span>
      </p>
      {current.error && <Alert tone="error">{current.error}</Alert>}
    </Card>
  );
}

function OwedCard({ orders, failed }: { orders: Order[] | null; failed: boolean }) {
  const owed = orders?.reduce((sum, o) => sum + orderBalance(o), 0);
  const overdue = orders?.filter((o) => isOverdue(o, Date.now())).length;
  return (
    <Link href="/pedidos" className="flex min-w-0 flex-col gap-2 rounded-card border border-pos-edge bg-pos-card p-6 shadow-card transition-[border-color,box-shadow,translate] hover:-translate-y-0.5 hover:border-pos-field hover:shadow-hover">
      <h3 className="text-label font-semibold text-pos-slate">Te deben</h3>
      <p>
        <span className="block text-heading font-semibold">
          <RollingAmount cents={owed ?? null} />
        </span>
      </p>
      <p className={cx("text-label font-semibold", overdue ? "text-pos-rose-ink" : "text-pos-slate")}>
        {overdue === undefined ? (failed ? "No se pudo cargar." : "Cargando…") : overdue === 0 ? "Sin pedidos vencidos" : `${overdue} ${overdue === 1 ? "pedido vencido" : "pedidos vencidos"}`}
      </p>
    </Link>
  );
}
