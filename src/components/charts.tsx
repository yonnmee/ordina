"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CHANNEL_LABEL, CHANNELS } from "@/lib/labels";
import { formatRD, getCurrencySymbol } from "@/lib/money";
import { datesInRange, formatBusinessDate, formatHour, formatShortDate } from "@/lib/time";
import type { Report } from "@/lib/types";

// Variables de globals.css: los gráficos siguen la paleta.
const INK = "var(--pos-black)";
const SLATE = "var(--pos-slate)";
const BLUE = "var(--pos-blue)";
const CYAN = "var(--pos-cyan)";
const GREEN = "var(--pos-green)";
const AMBER = "var(--pos-amber)";
const ROSE = "var(--pos-rose)";

function compactRD(cents: number): string {
  const rd = cents / 100;
  if (rd >= 1000) return `${getCurrencySymbol()} ${(rd / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k`;
  return `${getCurrencySymbol()} ${Math.round(rd)}`;
}

function niceMax(value: number): number {
  if (value <= 0) return 100_00;
  const exp = Math.pow(10, Math.floor(Math.log10(value)));
  const f = value / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * exp;
}

type ChartPoint = { key: string; tick: string; title: string; sales: number; expenses: number };

/** Un punto por hora (hora de Santo Domingo), siempre al menos de 8 a. m. a 6 p. m. */
function hourlyPoints(hourly: Report["hourly"]): ChartPoint[] {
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
function dailyPoints(from: string, to: string, daily: { date: string; sales_cents: number; expenses_cents: number }[]): ChartPoint[] {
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

  // Se dibuja al ancho real para que el texto no crezca con la tarjeta.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setW(Math.max(280, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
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
  const fillId = useId();

  return (
    <div ref={box}>
      <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-pos-slate">
        <span className="flex items-center gap-1.5">
          <svg width="22" height="10" aria-hidden>
            <rect x="0" y="2" width="22" height="6" fill={BLUE} fillOpacity="0.2" />
            <line x1="0" y1="2" x2="22" y2="2" stroke={BLUE} strokeWidth="2.5" />
          </svg>
          Ingresos (ventas pagadas)
        </span>
        <span className="flex items-center gap-1.5">
          <svg width="22" height="10" aria-hidden>
            <line x1="0" y1="5" x2="22" y2="5" stroke={ROSE} strokeWidth="2" strokeDasharray="5 3" />
          </svg>
          Gastos activos
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block" role="img" aria-label={`Ingresos y gastos por ${byDay ? "día" : "hora"}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={SLATE} strokeOpacity="0.18" strokeDasharray={t === 0 ? undefined : "4 4"} />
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
            <defs>
              <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={BLUE} stopOpacity="0.38" />
                <stop offset="1" stopColor={BLUE} stopOpacity="0.03" />
              </linearGradient>
            </defs>
            <path d={area} fill={`url(#${fillId})`} />
            <path d={path("sales")} fill="none" stroke={BLUE} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            <path d={path("expenses")} fill="none" stroke={ROSE} strokeWidth="2" strokeDasharray="6 4" strokeLinejoin="round" />
            {series.map((s, i) =>
              s.sales > 0 ? (
                <circle key={s.key} cx={x(i)} cy={y(s.sales)} r="3.5" fill="#fff" stroke={BLUE} strokeWidth="2">
                  <title>{`${s.title}: ventas ${formatRD(s.sales)}, gastos ${formatRD(s.expenses)}`}</title>
                </circle>
              ) : null,
            )}
          </>
        )}
        {empty && (
          <text x={pad.l + iw / 2} y={pad.t + ih / 2} textAnchor="middle" fontSize="13" fill={SLATE}>
            {report.kind === "shift" ? "Sin movimientos en este turno" : "Sin movimientos en estas fechas"}
          </text>
        )}
      </svg>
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
          <span className="h-3 w-3 rounded-full" style={{ background: BLUE }} /> Efectivo
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full" style={{ background: CYAN }} /> Transferencia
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
          <div className="flex h-7 w-full gap-0.5 overflow-hidden rounded-lg bg-pos-bg">
            {r.cash_cents > 0 && (
              <div style={{ width: `${(r.cash_cents / max) * 100}%`, background: BLUE }} title={`Efectivo ${formatRD(r.cash_cents)}`} />
            )}
            {r.transfer_cents > 0 && (
              <div
                style={{ width: `${(r.transfer_cents / max) * 100}%`, background: CYAN }}
                className="rounded-r-lg"
                title={`Transferencia ${formatRD(r.transfer_cents)}`}
              />
            )}
          </div>
          <div className="mt-1 flex justify-between font-sans text-xs text-pos-slate tabular-nums">
            <span>Efectivo {formatRD(r.cash_cents)}</span>
            <span>Transferencia {formatRD(r.transfer_cents)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/** PRODUCTOS MÁS VENDIDOS: top 3 + Otros. */
export function TopProductsDonut({ products }: { products: Report["top_products"] }) {
  const colors = [BLUE, CYAN, GREEN, AMBER];
  const top = products.slice(0, 3).map((p) => ({ label: p.item_name, units: p.units }));
  const rest = products.slice(3).reduce((s, p) => s + p.units, 0);
  if (rest > 0) top.push({ label: "Otros", units: rest });
  const total = top.reduce((s, p) => s + p.units, 0);

  if (total === 0) return <p className="py-10 text-center text-sm text-pos-slate">Sin productos vendidos.</p>;

  const R = 52;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <svg viewBox="0 0 140 140" className="h-40 w-40 shrink-0" role="img" aria-label="Productos más vendidos">
        <circle cx="70" cy="70" r={R} fill="none" stroke="var(--pos-bg)" strokeWidth="22" />
        {top.map((p, i) => {
          const len = (p.units / total) * C;
          const gap = top.length > 1 ? Math.min(1.5, len / 2) : 0; // separación blanca entre segmentos
          const seg = (
            <circle
              key={p.label}
              cx="70"
              cy="70"
              r={R}
              fill="none"
              stroke={colors[i]}
              strokeWidth="22"
              strokeDasharray={`${len - gap} ${C - len + gap}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 70 70)"
            >
              <title>{`${p.label}: ${p.units}`}</title>
            </circle>
          );
          offset += len;
          return seg;
        })}
        <text x="70" y="68" textAnchor="middle" fontSize="20" fontWeight="600" fill={INK} className="tabular-nums">
          {total}
        </text>
        <text x="70" y="85" textAnchor="middle" fontSize="10" fill={SLATE}>
          unidades
        </text>
      </svg>
      <ul className="flex w-full min-w-0 flex-1 flex-col gap-2">
        {top.map((p, i) => (
          <li key={p.label} className="flex items-center gap-2 text-sm">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: colors[i] }} />
            <span className="min-w-0 flex-1 truncate">{p.label}</span>
            <span className="font-semibold tabular-nums">{p.units}</span>
            <span className="w-10 text-right text-xs text-pos-slate tabular-nums">{Math.round((p.units / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
