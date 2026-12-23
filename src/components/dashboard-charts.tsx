"use client";

import { useState } from "react";
import { formatRD } from "@/lib/money";
import { compactRD, niceMax, useChartWidth, type ChartPoint } from "./charts";

const SLATE = "var(--pos-slate)";
const LINE = "var(--pos-line)";
const INCOME = "var(--pos-green)";
const OUT = "var(--pos-chart-out)";
const H = 170;
const PAD = { l: 52, r: 6, t: 8, b: 22 };

/** Barras (ingresos y egresos) o línea (solo ventas) con cuadrícula, etiquetas y detalle al pasar el dedo o el mouse. */
export function PointsChart({ points, kind, label }: { points: ChartPoint[]; kind: "bars" | "line"; label: string }) {
  const [box, W] = useChartWidth(320);
  const [active, setActive] = useState<number | null>(null);
  const bars = kind === "bars";
  const max = niceMax(Math.max(0, ...points.map((p) => (bars ? Math.max(p.sales, p.expenses) : p.sales))));
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const slot = iw / Math.max(1, points.length);
  const x = (i: number) => PAD.l + slot * (i + 0.5);
  const y = (v: number) => PAD.t + ih - (v / max) * ih;
  const bar = Math.max(1.5, Math.min(14, slot * 0.34));
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor(iw / 46))));
  const point = active === null ? undefined : points[active];

  function pick(e: React.PointerEvent<SVGSVGElement>) {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setActive(Math.max(0, Math.min(points.length - 1, Math.floor((px - PAD.l) / slot))));
  }

  return (
    <div ref={box} className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        className="block touch-pan-y"
        role="img"
        aria-label={label}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={() => setActive(null)}
      >
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(f * max)} y2={y(f * max)} stroke={LINE} />
            <text x={PAD.l - 8} y={y(f * max) + 4} textAnchor="end" fontSize="10.5" fill={SLATE} className="tabular-nums">
              {compactRD(f * max).replace("RD$ ", "$")}
            </text>
          </g>
        ))}
        {active !== null && point && <rect x={x(active) - slot / 2} y={PAD.t} width={slot} height={ih} fill="var(--pos-soft)" />}
        {points.map((p, i) =>
          i % labelEvery === 0 ? (
            <text key={p.key} x={x(i)} y={H - 5} textAnchor="middle" fontSize="10.5" fill={SLATE}>
              {p.tick}
            </text>
          ) : null,
        )}
        {bars ? (
          points.map((p, i) => (
            <g key={p.key}>
              {p.sales > 0 && <rect x={x(i) - bar - 1} y={y(p.sales)} width={bar} height={y(0) - y(p.sales)} rx="1.5" fill={INCOME} />}
              {p.expenses > 0 && <rect x={x(i) + 1} y={y(p.expenses)} width={bar} height={y(0) - y(p.expenses)} rx="1.5" fill={OUT} />}
            </g>
          ))
        ) : (
          <>
            <path d={points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.sales).toFixed(1)}`).join(" ")} fill="none" stroke={INCOME} strokeWidth="2" strokeLinejoin="round" />
            {points.map((p, i) => (
              <circle key={p.key} cx={x(i)} cy={y(p.sales)} r={i === active ? 5 : Math.min(3.5, slot * 0.32)} fill={INCOME} stroke="var(--pos-card)" strokeWidth="1.5" />
            ))}
          </>
        )}
      </svg>
      {active !== null && point && (
        <div
          className="pointer-events-none absolute -top-2 z-10 w-40 rounded-lg border border-pos-edge bg-pos-card p-2.5 text-xs shadow-float"
          style={{ left: Math.max(0, Math.min(W - 160, x(active) > W / 2 ? x(active) - slot / 2 - 166 : x(active) + slot / 2 + 6)) }}
        >
          <p className="mb-1 font-semibold">{point.title}</p>
          <p className="flex justify-between gap-2 text-pos-slate">
            Ingresos <span className="font-semibold text-pos-ink tabular-nums">{formatRD(point.sales)}</span>
          </p>
          {bars && (
            <p className="flex justify-between gap-2 text-pos-slate">
              Egresos <span className="font-semibold text-pos-ink tabular-nums">{formatRD(point.expenses)}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-pos-slate">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-[2px]" style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** Barra horizontal dividida en partes; `max` permite comparar varias barras con la misma escala. */
export function SplitBar({ parts, max, className = "h-4" }: { parts: { value: number; color: string; label: string }[]; max?: number; className?: string }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const scale = Math.max(1, max ?? total);
  return (
    <div className={`flex w-full gap-0.5 overflow-hidden rounded-[3px] bg-pos-fill ${className}`}>
      {parts.map((p) => (p.value > 0 ? <div key={p.label} title={`${p.label}: ${formatRD(p.value)}`} style={{ width: `${(p.value / scale) * 100}%`, background: p.color }} /> : null))}
    </div>
  );
}
