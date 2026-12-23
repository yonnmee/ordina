"use client";

import { useEffect, useRef, useState } from "react";
import { CHANNEL_LABEL, CHANNELS } from "@/lib/labels";
import { formatRD } from "@/lib/money";
import { datesInRange, formatBusinessDate, formatHour, formatShortDate } from "@/lib/time";
import type { Report } from "@/lib/types";

// Variables de globals.css: los gráficos siguen la paleta. Verde = ingresos y azul = gastos.
const INK = "var(--pos-ink)";
const SLATE = "var(--pos-slate)";
const INCOME = "var(--pos-green)";
const EXPENSE = "var(--pos-blue)";
const CATEGORY_COLORS = ["var(--pos-chart-1)", "var(--pos-chart-2)", "var(--pos-chart-3)", "var(--pos-chart-4)"];
const [CASH, TRANSFER] = CATEGORY_COLORS;

export function compactRD(cents: number): string {
  const rd = cents / 100;
  if (rd >= 1000) return `RD$ ${(rd / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k`;
  return `RD$ ${Math.round(rd)}`;
}

export function niceMax(value: number): number {
  if (value <= 0) return 100_00;
  const exp = Math.pow(10, Math.floor(Math.log10(value)));
  const f = value / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * exp;
}

/** Ancho real de la caja del gráfico, para que el texto no crezca con la tarjeta. */
export function useChartWidth(initial = 640) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(220, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [box, width] as const;
}

export type ChartPoint = { key: string; tick: string; title: string; sales: number; expenses: number };

/** Un punto por hora (hora de Santo Domingo), siempre al menos de 8 a. m. a 6 p. m. */
export function hourlyPoints(hourly: Report["hourly"]): ChartPoint[] {
  const hoursWithData = hourly.map((h) => h.hour);
  const start = Math.min(8, ...hoursWithData);
  const end = Math.max(18, ...hoursWithData);
  const byHour = new Map(hourly.map((h) => [h.hour, h]));
  return Array.from({ length: end - start + 1 }, (_, i) => start + i).map((h) => ({
    key: String(h),
    tick: formatHour(h).replace(" a. m.", "a").replace(" p. m.", "p"),
    title: formatHour(h),
    sales: byHour.get(h)?.sales_cents ?? 0,
    expenses: byHour.get(h)?.expenses_cents ?? 0,
  }));
}

/** Un punto por día del rango; los días sin turnos quedan en cero. */
export function dailyPoints(from: string, to: string, daily: { date: string; sales_cents: number; expenses_cents: number }[]): ChartPoint[] {
  const byDate = new Map(daily.map((d) => [d.date, d]));
  return datesInRange(from, to).map((date) => ({
    key: date,
    tick: formatShortDate(date),
    title: formatBusinessDate(date),
    sales: byDate.get(date)?.sales_cents ?? 0,
    expenses: byDate.get(date)?.expenses_cents ?? 0,
  }));
}

/** INGRESOS VS GASTOS: por hora en un turno o un solo día; por día en un rango. */
export function IncomeExpenseChart({ report }: { report: Report }) {
  const byDay = report.kind === "range" && report.from !== report.to;
  const series = byDay ? dailyPoints(report.from, report.to, report.daily) : hourlyPoints(report.hourly);
  const max = niceMax(Math.max(...series.map((s) => Math.max(s.sales, s.expenses))));

  const [box, W] = useChartWidth();
  const H = 260;
  const pad = { l: 64, r: 16, t: 16, b: 30 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const x = (i: number) => pad.l + (i / (series.length - 1)) * iw;
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const path = (key: "sales" | "expenses") => series.map((s, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(s[key]).toFixed(1)}`).join(" ");
  const area = `${path("sales")} L${x(series.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const labelEvery = Math.max(1, Math.ceil(series.length / Math.max(2, Math.floor(iw / 48))));
  const empty = report.hourly.length === 0;
  const [active, setActive] = useState<number | null>(null);
  const point = active === null ? undefined : series[active];

  function pick(e: React.PointerEvent<SVGSVGElement>) {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setActive(Math.max(0, Math.min(series.length - 1, Math.round(((px - pad.l) / iw) * (series.length - 1)))));
  }

  return (
    <div ref={box} className="relative">
      <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-pos-slate">
        <span className="flex items-center gap-1.5">
          <svg width="22" height="10" aria-hidden>
            <line x1="1" y1="5" x2="21" y2="5" stroke={INCOME} strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          Ingresos (ventas pagadas)
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="22" height="10" aria-hidden>
            <line x1="0" y1="5" x2="22" y2="5" stroke={EXPENSE} strokeWidth="2" strokeDasharray="5 3" />
          </svg>
          Gastos activos
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block touch-pan-y print:h-auto print:w-full" onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setActive(null)} role="img" aria-label={`Ingresos y gastos por ${byDay ? "día" : "hora"}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={SLATE} strokeOpacity="0.16" />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill={SLATE} className="tabular-nums">
              {compactRD(t)}
            </text>
          </g>
        ))}
        {series.map((s, i) =>
          i % labelEvery === 0 ? (
            <text key={s.key} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill={SLATE}>
              {s.tick}
            </text>
          ) : null,
        )}
        {!empty && (
          <>
            <path d={area} fill={INCOME} fillOpacity="0.07" />
            <path d={path("sales")} fill="none" stroke={INCOME} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            <path d={path("expenses")} fill="none" stroke={EXPENSE} strokeWidth="2" strokeDasharray="6 4" strokeLinejoin="round" />
            {active !== null && point && (
              <g pointerEvents="none">
                <line x1={x(active)} x2={x(active)} y1={pad.t} y2={y(0)} stroke={SLATE} strokeOpacity="0.4" />
                <circle cx={x(active)} cy={y(point.expenses)} r="4.5" fill={EXPENSE} stroke="var(--pos-card)" strokeWidth="2" />
                <circle cx={x(active)} cy={y(point.sales)} r="4.5" fill={INCOME} stroke="var(--pos-card)" strokeWidth="2" />
              </g>
            )}
          </>
        )}
        {empty && (
          <text x={pad.l + iw / 2} y={pad.t + ih / 2} textAnchor="middle" fontSize="13" fill={SLATE}>
            {report.kind === "shift" ? "Sin movimientos en este turno" : "Sin movimientos en estas fechas"}
          </text>
        )}
      </svg>
      {!empty && active !== null && point && (
        <div
          className="pointer-events-none absolute top-8 z-10 w-44 rounded-xl border border-pos-edge bg-pos-card p-3 text-xs shadow-float"
          style={{ left: Math.max(0, Math.min(W - 176, x(active) > W / 2 ? x(active) - 188 : x(active) + 12)) }}
        >
          <p className="mb-1.5 font-semibold text-pos-ink">{point.title}</p>
          <p className="flex justify-between gap-2 text-pos-slate">
            Ingresos <span className="font-semibold text-pos-ink tabular-nums">{formatRD(point.sales)}</span>
          </p>
          <p className="mt-0.5 flex justify-between gap-2 text-pos-slate">
            Gastos <span className="font-semibold text-pos-ink tabular-nums">{formatRD(point.expenses)}</span>
          </p>
        </div>
      )}
    </div>
  );
}

/** VENTAS POR CANAL: cada barra dividida en Efectivo y Transferencia. */
export function ChannelBars({ byChannel, channel }: { byChannel: Report["by_channel"]; channel: Report["channel"] }) {
  const rows = (channel ? [channel] : [...CHANNELS]).map(
    (c) => byChannel.find((b) => b.channel === c) ?? { channel: c, count: 0, cash_cents: 0, transfer_cents: 0, total_cents: 0 },
  );
  const max = Math.max(1, ...rows.map((r) => r.total_cents));
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap gap-4 text-xs text-pos-slate">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full" style={{ background: CASH }} /> Efectivo
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full" style={{ background: TRANSFER }} /> Transferencia
        </span>
      </div>
      {rows.map((r) => (
        <div key={r.channel}>
          <div className="mb-1.5 flex items-baseline justify-between gap-2">
            <span className="text-sm font-semibold">
              {CHANNEL_LABEL[r.channel]} <span className="font-normal text-pos-slate">· {r.count} {r.count === 1 ? "venta" : "ventas"}</span>
            </span>
            <span className="text-sm font-semibold tabular-nums">{formatRD(r.total_cents)}</span>
          </div>
          <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-pos-fill">
            {r.cash_cents > 0 && (
              <div style={{ width: `${(r.cash_cents / max) * 100}%`, background: CASH }} title={`Efectivo ${formatRD(r.cash_cents)}`} />
            )}
            {r.transfer_cents > 0 && (
              <div
                style={{ width: `${(r.transfer_cents / max) * 100}%`, background: TRANSFER }}
                title={`Transferencia ${formatRD(r.transfer_cents)}`}
              />
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-pos-slate tabular-nums">
            <span>Efectivo {formatRD(r.cash_cents)}</span>
            <span>Transferencia {formatRD(r.transfer_cents)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Dona con leyenda: los tres primeros y "Otros". `format` es el texto de cada valor en la leyenda. */
export function Ring({
  items,
  label,
  empty,
  center,
  centerLabel,
  format = String,
}: {
  items: { label: string; value: number }[];
  label: string;
  empty: string;
  center: string;
  centerLabel: string;
  format?: (value: number) => string;
}) {
  const top = items.slice(0, 3);
  const rest = items.slice(3).reduce((s, p) => s + p.value, 0);
  if (rest > 0) top.push({ label: "Otros", value: rest });
  const total = top.reduce((s, p) => s + p.value, 0);
  if (total <= 0) return <p className="py-10 text-center text-sm text-pos-slate">{empty}</p>;

  const R = 56;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="flex items-center gap-4 sm:gap-5">
      <svg viewBox="0 0 140 140" className="h-24 w-24 min-[360px]:h-32 min-[360px]:w-32 shrink-0 sm:h-36 sm:w-36" role="img" aria-label={label}>
        {top.map((p, i) => {
          const len = (p.value / total) * C;
          const gap = top.length > 1 ? Math.min(2, len / 2) : 0; // separación blanca entre segmentos
          const seg = (
            <circle
              key={p.label}
              cx="70"
              cy="70"
              r={R}
              fill="none"
              stroke={CATEGORY_COLORS[i]}
              strokeWidth="18"
              strokeDasharray={`${len - gap} ${C - len + gap}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 70 70)"
            >
              <title>{`${p.label}: ${format(p.value)}`}</title>
            </circle>
          );
          offset += len;
          return seg;
        })}
        <text x="70" y="73" textAnchor="middle" fontSize="22" fontWeight="700" fill={INK} className="tabular-nums">
          {center}
        </text>
        <text x="70" y="89" textAnchor="middle" fontSize="10" fill={SLATE}>
          {centerLabel}
        </text>
      </svg>
      <ul className="flex min-w-0 flex-1 flex-col gap-2.5">
        {top.map((p, i) => (
          <li key={p.label} className="flex items-start gap-2 text-[13px] leading-tight">
            <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CATEGORY_COLORS[i] }} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold whitespace-nowrap tabular-nums">{format(p.value)}</span>
              <span className="flex gap-1 text-pos-slate">
                <span className="truncate" title={p.label}>
                  {p.label}
                </span>
                <span className="shrink-0 whitespace-nowrap">· {Math.round((p.value / total) * 100)}%</span>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** PRODUCTOS MÁS VENDIDOS: top 3 + Otros. */
export function TopProductsDonut({ products }: { products: Report["top_products"] }) {
  const units = products.reduce((s, p) => s + p.units, 0);
  return (
    <Ring
      label="Productos más vendidos"
      empty="Sin productos vendidos."
      items={products.map((p) => ({ label: p.item_name, value: p.units }))}
      center={String(units)}
      centerLabel="unidades"
    />
  );
}
