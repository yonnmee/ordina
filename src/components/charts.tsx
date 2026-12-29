"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CHANNEL_LABEL, CHANNELS } from "@/lib/labels";
import { formatRD, getCurrencySymbol } from "@/lib/money";
import { datesInRange, formatBusinessDate, formatHour, formatShortDate } from "@/lib/time";
import type { Report } from "@/lib/types";

// Variables de globals.css: los gráficos siguen la paleta. Azul = ingresos y rojo = gastos.
const INK = "var(--pos-ink)";
const SLATE = "var(--pos-slate)";
const INCOME = "var(--pos-brand)";
const EXPENSE = "var(--pos-expense)";
const CATEGORY_COLORS = ["var(--pos-chart-1)", "var(--pos-chart-2)", "var(--pos-chart-3)", "var(--pos-chart-4)", "var(--pos-chart-5)"];
const [CASH, TRANSFER] = CATEGORY_COLORS;

export function compactRD(cents: number): string {
  const rd = cents / 100;
  if (rd >= 1000) return `${getCurrencySymbol()} ${(rd / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k`;
  return `${getCurrencySymbol()} ${Math.round(rd)}`;
}

/** Etiqueta corta de los ejes: "$12.5k". */
export const axisRD = (cents: number) => compactRD(cents).replace("RD$ ", "$");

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

/**
 * Curva suave que pasa por todos los puntos sin subir ni bajar más que ellos (interpolación monótona):
 * así la línea nunca muestra montos que no existen, como ventas bajo cero.
 */
export function smoothPath(points: { x: number; y: number }[]): string {
  const n = points.length;
  if (n === 0) return "";
  const slope = points.slice(1).map((p, i) => (p.y - points[i].y) / (p.x - points[i].x));
  const tangent = points.map((_, i) => {
    if (i === 0 || i === n - 1) return slope[i === 0 ? 0 : n - 2] ?? 0;
    const [a, b] = [slope[i - 1], slope[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  const f = (v: number) => v.toFixed(1);
  return points.reduce((d, p, i) => {
    if (i === 0) return `M${f(p.x)},${f(p.y)}`;
    const prev = points[i - 1];
    const third = (p.x - prev.x) / 3;
    return `${d} C${f(prev.x + third)},${f(prev.y + tangent[i - 1] * third)} ${f(p.x - third)},${f(p.y - tangent[i] * third)} ${f(p.x)},${f(p.y)}`;
  }, "");
}

/** Ingresos (línea azul con relleno degradado) y gastos (línea roja), con detalle al pasar el dedo o el mouse. */
export function AreaChart({ series, label, empty }: { series: ChartPoint[]; label: string; empty: string }) {
  const [box, W] = useChartWidth();
  const gradient = useId();
  const [active, setActive] = useState<number | null>(null);
  const hasData = series.some((s) => s.sales > 0 || s.expenses > 0);
  const max = niceMax(Math.max(0, ...series.map((s) => Math.max(s.sales, s.expenses))));
  const H = 300;
  const pad = { l: 50, r: 24, t: 12, b: 28 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const step = iw / Math.max(1, series.length - 1);
  const x = (i: number) => pad.l + i * step;
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const line = (key: "sales" | "expenses") => smoothPath(series.map((s, i) => ({ x: x(i), y: y(s[key]) })));
  const labelEvery = Math.max(1, Math.ceil(series.length / Math.max(2, Math.floor(iw / 52))));
  const point = active === null ? undefined : series[active];

  function pick(e: React.PointerEvent<SVGSVGElement>) {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setActive(Math.max(0, Math.min(series.length - 1, Math.round((px - pad.l) / step))));
  }

  return (
    <div ref={box} className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block touch-pan-y print:h-auto print:w-full" onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setActive(null)} role="img" aria-label={label}>
        <defs>
          <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={INCOME} stopOpacity="0.28" />
            <stop offset="1" stopColor={INCOME} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={W - pad.r} y1={y(f * max)} y2={y(f * max)} stroke="var(--pos-line)" />
            <text x={pad.l - 8} y={y(f * max) + 4} textAnchor="end" fontSize="12" fill={SLATE} className="tabular-nums">
              {axisRD(f * max)}
            </text>
          </g>
        ))}
        <line x1={pad.l} x2={pad.l} y1={pad.t} y2={y(0)} stroke="var(--pos-line)" />
        {series.map((s, i) =>
          i % labelEvery === 0 ? (
            <text key={s.key} x={x(i)} y={H - 6} textAnchor="middle" fontSize="12" fill={SLATE}>
              {s.tick}
            </text>
          ) : null,
        )}
        {hasData ? (
          <>
            <path d={`${line("sales")} L${x(series.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill={`url(#${gradient})`} />
            <path d={line("expenses")} fill="none" stroke={EXPENSE} strokeWidth="2" strokeLinecap="round" />
            <path d={line("sales")} fill="none" stroke={INCOME} strokeWidth="2.5" strokeLinecap="round" />
            {/* Con muchos días en pantalla chica, los puntos taparían la línea. */}
            {step >= 16 && series.map((s, i) => <circle key={s.key} cx={x(i)} cy={y(s.sales)} r="3.5" fill="var(--pos-card)" stroke={INCOME} strokeWidth="2" />)}
            {active !== null && point && (
              <g pointerEvents="none">
                <line x1={x(active)} x2={x(active)} y1={pad.t} y2={y(0)} stroke={INCOME} strokeOpacity="0.35" strokeDasharray="3 3" />
                <circle cx={x(active)} cy={y(point.expenses)} r="4.5" fill="var(--pos-card)" stroke={EXPENSE} strokeWidth="2.5" />
                <circle cx={x(active)} cy={y(point.sales)} r="5" fill="var(--pos-card)" stroke={INCOME} strokeWidth="2.5" />
              </g>
            )}
          </>
        ) : (
          <text x={pad.l + iw / 2} y={pad.t + ih / 2 - 8} textAnchor="middle" fontSize="13" fill={SLATE}>
            {empty}
          </text>
        )}
      </svg>
      {hasData && active !== null && point && (
        <div
          className="pointer-events-none absolute top-2 z-10 w-48 rounded-card border border-pos-edge bg-pos-card p-3 text-xs shadow-float"
          style={{ left: Math.max(0, Math.min(W - 192, x(active) > W / 2 ? x(active) - 204 : x(active) + 12)) }}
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

/** INGRESOS VS GASTOS: por hora en un turno o un solo día; por día en un rango. */
export function IncomeExpenseChart({ report }: { report: Report }) {
  const byDay = report.kind === "range" && report.from !== report.to;
  return (
    <div className="flex flex-col gap-3">
      <Legend items={[{ color: INCOME, label: "Ingresos (ventas pagadas)" }, { color: EXPENSE, label: "Gastos activos" }]} />
      <AreaChart
        series={byDay ? dailyPoints(report.from, report.to, report.daily) : hourlyPoints(report.hourly)}
        label={`Ingresos y gastos por ${byDay ? "día" : "hora"}`}
        empty={report.kind === "shift" ? "Sin movimientos en este turno" : "Sin movimientos en estas fechas"}
      />
    </div>
  );
}

export function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[0.8125rem] text-pos-ink">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** VENTAS POR CANAL: cada barra dividida en Efectivo y Transferencia. */
export function ChannelBars({ byChannel, channel }: { byChannel: Report["by_channel"]; channel: Report["channel"] }) {
  const rows = (channel ? [channel] : [...CHANNELS]).map(
    (c) => byChannel.find((b) => b.channel === c) ?? { channel: c, count: 0, cash_cents: 0, transfer_cents: 0, prepaid_cents: 0, total_cents: 0 },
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
            {r.prepaid_cents > 0 && <span>Abono anterior {formatRD(r.prepaid_cents)}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Dona con leyenda: hasta cinco partes; si hay más, las cuatro primeras y "Otros". `format` es el texto de cada valor en la leyenda. */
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
  const top = items.slice(0, items.length > 5 ? 4 : 5);
  const rest = items.slice(top.length).reduce((s, p) => s + p.value, 0);
  if (rest > 0) top.push({ label: "Otros", value: rest });
  const total = top.reduce((s, p) => s + p.value, 0);
  if (total <= 0) return <p className="py-10 text-center text-sm text-pos-slate">{empty}</p>;

  const R = 60;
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
              strokeWidth="14"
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
      <ul className="flex max-w-72 min-w-0 flex-1 flex-col gap-2.5">
        {top.map((p, i) => (
          <li key={p.label} className="flex items-start gap-2 text-[13px] leading-tight">
            <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CATEGORY_COLORS[i] }} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline justify-between gap-x-2 whitespace-nowrap tabular-nums">
                <span className="font-semibold">{format(p.value)}</span>
                <span className="text-xs text-pos-slate">{Math.round((p.value / total) * 100)}%</span>
              </span>
              <span className="line-clamp-2 text-pos-slate" title={p.label}>
                {p.label}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** PRODUCTOS MÁS VENDIDOS: los primeros y "Otros". */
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
