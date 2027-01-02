"use client";

import { useState } from "react";
import { formatRD } from "@/lib/money";
import { axisRD, niceMax, useChartWidth, type ChartPoint } from "./charts";

const SLATE = "var(--pos-slate)";
const LINE = "var(--pos-line)";
const INCOME = "var(--pos-brand)";
const OUT = "var(--pos-expense)";
const H = 170;
const PAD = { l: 52, r: 6, t: 8, b: 22 };

/** Barras de ingresos y egresos con cuadrícula, etiquetas y detalle al pasar el dedo o el mouse. */
export function PointsChart({ points, label }: { points: ChartPoint[]; label: string }) {
  const [box, W] = useChartWidth(320);
  const [active, setActive] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...points.map((p) => Math.max(p.sales, p.expenses))));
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
              {axisRD(f * max)}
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
        {points.map((p, i) => (
          <g key={p.key}>
            {p.sales > 0 && <rect x={x(i) - bar - 1} y={y(p.sales)} width={bar} height={y(0) - y(p.sales)} rx={Math.min(3, bar / 2)} fill={INCOME} />}
            {p.expenses > 0 && <rect x={x(i) + 1} y={y(p.expenses)} width={bar} height={y(0) - y(p.expenses)} rx={Math.min(3, bar / 2)} fill={OUT} />}
          </g>
        ))}
      </svg>
      {active !== null && point && (
        <div
          className="pointer-events-none absolute -top-2 z-10 w-44 rounded-card border border-pos-edge bg-pos-card p-2.5 text-xs shadow-float"
          style={{ left: Math.max(0, Math.min(W - 176, x(active) > W / 2 ? x(active) - slot / 2 - 182 : x(active) + slot / 2 + 6)) }}
        >
          <p className="mb-1 font-semibold">{point.title}</p>
          <p className="flex justify-between gap-2 text-pos-slate">
            Ingresos <span className="font-semibold text-pos-ink tabular-nums">{formatRD(point.sales)}</span>
          </p>
          <p className="flex justify-between gap-2 text-pos-slate">
            Egresos <span className="font-semibold text-pos-ink tabular-nums">{formatRD(point.expenses)}</span>
          </p>
        </div>
      )}
    </div>
  );
}
