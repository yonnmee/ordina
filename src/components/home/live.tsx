"use client";

import Link from "next/link";
import { useState } from "react";
import { isOverdue, orderBalance, periodRange, previousRange, trendPercent } from "@/lib/business";
import { formatRD } from "@/lib/money";
import { businessDateToday, datesInRange, formatDateTime, formatShortDate, formatTime } from "@/lib/time";
import type { Order, RangeReport } from "@/lib/types";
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
    <section aria-label="En vivo" className="flex flex-col gap-3">
      <SectionTitle live>En vivo</SectionTitle>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SoldCard />
        <MonthCard />
        <OwedCard orders={data?.orders ?? null} failed={!!error} />
      </div>
    </section>
  );
}

const VIEWS = [
  { value: "today", label: "Hoy", title: "Vendido hoy" },
  { value: "yesterday", label: "Ayer", title: "Vendido ayer" },
  { value: "week", label: "7 días", title: "Vendido en 7 días" },
] as const;

function SoldCard() {
  const [view, setView] = useState<(typeof VIEWS)[number]["value"]>("today");
  const { shift } = useShift();
  const today = businessDateToday();
  const { from } = periodRange("7d", today);
  const { report, known, error } = useRange(from, today, shift?.id);
  const days = datesInRange(from, today);
  const perDay = days.map((date) => report?.daily.find((d) => d.date === date)?.sales_cents ?? 0);
  const max = Math.max(1, ...perDay);

  const date = view === "today" ? today : days[days.length - 2];
  const cents = view === "week" ? (report?.totals.sales_total_cents ?? 0) : perDay[days.indexOf(date)];
  const count = view === "week" ? (report?.totals.sales_count ?? 0) : (report?.shifts.filter((s) => s.business_date === date).reduce((sum, s) => sum + s.totals.sales_count, 0) ?? 0);
  // Un turno que quedó abierto de otro día lleva la fecha, para que no parezca de hoy.
  const since = shift && (shift.business_date === today ? formatTime(shift.opened_at) : formatDateTime(shift.opened_at));

  return (
    <div className="brand-band flex min-w-0 flex-col gap-3 rounded-card p-5 text-white shadow-card sm:col-span-2">
      <h3 className="text-base font-semibold">{VIEWS.find((v) => v.value === view)!.title}</h3>
      <div role="radiogroup" aria-label="Qué días ver" className="flex w-fit gap-1 rounded-full bg-pos-scrim/35 p-1">
        {VIEWS.map((v) => (
          <button
            key={v.value}
            type="button"
            role="radio"
            aria-checked={view === v.value}
            onClick={() => setView(v.value)}
            className={cx("h-11 min-w-16 rounded-full px-3 text-sm font-semibold focus-visible:outline-white", view === v.value ? "bg-white text-pos-navy" : "hover:bg-white/15")}
          >
            {v.label}
          </button>
        ))}
      </div>
      <div className="flex flex-1 flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <p className="text-[clamp(1.75rem,1.2rem+2vw,2.25rem)] leading-tight font-bold">
            <Amount value={known ? formatRD(cents) : "—"} />
          </p>
          <p className="mt-1 text-sm tabular-nums">{known ? `${count} ${count === 1 ? "venta" : "ventas"}` : "—"}</p>
          <p className="text-sm">{since ? `Caja abierta desde ${since}` : "Sin turno abierto"}</p>
        </div>
        <div
          role="img"
          aria-label={known ? `Ventas de los últimos 7 días: ${days.map((d, i) => `${formatShortDate(d)} ${formatRD(perDay[i])}`).join(", ")}` : "Ventas de los últimos 7 días: sin datos"}
          className="flex h-20 w-full max-w-56 items-end gap-1.5"
        >
          {days.map((d, i) => (
            <span key={d} title={known ? `${formatShortDate(d)}: ${formatRD(perDay[i])}` : undefined} className={cx("min-h-1 flex-1 rounded-t-md", d === today ? "bg-white" : "bg-white/35")} style={{ height: `${known ? (perDay[i] / max) * 100 : 0}%` }} />
          ))}
        </div>
      </div>
      {error && <p className="text-sm font-semibold" role="alert">No se pudieron cargar las ventas.</p>}
    </div>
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
    <Card className="flex min-w-0 flex-col gap-2 p-5">
      <h3 className="text-base font-semibold text-pos-slate">Vendido este mes</h3>
      <p className="@container">
        <span className="block text-[clamp(1.25rem,10cqi,1.75rem)] leading-tight font-bold">
          <Amount value={now === null ? "—" : formatRD(now)} />
        </span>
      </p>
      {trend !== null && (
        <p className="flex">
          <Trend value={trend} />
        </p>
      )}
      <div aria-hidden className="flex flex-col gap-1">
        <span className="h-1.5 rounded-full bg-pos-brand" style={{ width: `${((now ?? 0) / max) * 100}%` }} />
        <span className="h-1.5 rounded-full bg-pos-field" style={{ width: `${((past ?? 0) / max) * 100}%` }} />
      </div>
      <p className="text-[0.8125rem] text-pos-slate">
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
    <Link href="/pedidos" className="flex min-w-0 flex-col gap-2 rounded-card border border-pos-edge bg-pos-card p-5 shadow-card transition-[border-color,box-shadow] hover:border-pos-field hover:shadow-hover">
      <h3 className="text-base font-semibold text-pos-slate">Te deben</h3>
      <p className="@container">
        <span className="block text-[clamp(1.25rem,10cqi,1.75rem)] leading-tight font-bold">
          <Amount value={owed === undefined ? "—" : formatRD(owed)} />
        </span>
      </p>
      <p className={cx("text-sm font-semibold", overdue ? "text-pos-rose-ink" : "text-pos-slate")}>
        {overdue === undefined ? (failed ? "No se pudo cargar." : "Cargando…") : overdue === 0 ? "Sin pedidos vencidos" : `${overdue} ${overdue === 1 ? "pedido vencido" : "pedidos vencidos"}`}
      </p>
    </Link>
  );
}
