"use client";

import { useState } from "react";
import { formatRD } from "@/lib/money";
import type { ReceivableMonth } from "@/lib/business";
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

export const AGES = [
  { label: "30 días o menos", color: "var(--pos-age-1)" },
  { label: "31 a 60 días", color: "var(--pos-age-2)" },
  { label: "Más de 60 días", color: "var(--pos-age-3)" },
];

const monthName = (month: string, style: "short" | "long") => new Intl.DateTimeFormat("es-DO", { timeZone: "UTC", month: style }).format(new Date(`${month}-01T00:00:00Z`)).replace(".", "");

/** Saldo por cobrar de cada mes, en barras apiladas por antigüedad. */
export function ReceivablesChart({ rows }: { rows: ReceivableMonth[] }) {
  const [box, W] = useChartWidth(320);
  const H = 210;
  const total = (r: ReceivableMonth) => r.ages.reduce((s, c) => s + c, 0);
  const max = niceMax(Math.max(...rows.map(total)));
  const pad = { ...PAD, t: 20 };
  const ih = H - pad.t - pad.b;
  const slot = (W - pad.l - pad.r) / rows.length;
  const bar = Math.min(44, slot * 0.56);
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  return (
    <div ref={box}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block" role="img" aria-label="Por cobrar de cada mes, según antigüedad">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={W - pad.r} y1={y(f * max)} y2={y(f * max)} stroke={LINE} />
            <text x={pad.l - 8} y={y(f * max) + 4} textAnchor="end" fontSize="10.5" fill={SLATE} className="tabular-nums">
              {axisRD(f * max)}
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          const cx = pad.l + slot * (i + 0.5);
          const x0 = cx - bar / 2;
          const last = r.ages.findLastIndex((c) => c > 0);
          let sum = 0;
          return (
            <g key={r.month || "antes"}>
              {r.ages.map((cents, k) => {
                if (cents === 0) return null;
                const bottom = y(sum) - (sum > 0 ? 1.5 : 0); // separación blanca entre partes
                sum += cents;
                const height = Math.max(1.5, bottom - y(sum));
                const top = bottom - height;
                const radius = k === last ? Math.min(6, height, bar / 2) : 0;
                return (
                  <path
                    key={k}
                    fill={AGES[k].color}
                    d={`M${x0},${bottom} V${top + radius} Q${x0},${top} ${x0 + radius},${top} H${x0 + bar - radius} Q${x0 + bar},${top} ${x0 + bar},${top + radius} V${bottom} Z`}
                  >
                    <title>{`${r.older ? "Meses anteriores" : monthName(r.month, "long")} · ${AGES[k].label}: ${formatRD(cents)}`}</title>
                  </path>
                );
              })}
              {sum > 0 && (
                <text x={cx} y={y(sum) - 6} textAnchor="middle" fontSize="10.5" fontWeight="600" fill="var(--pos-ink)" className="tabular-nums">
                  {axisRD(sum)}
                </text>
              )}
              <text x={cx} y={H - 5} textAnchor="middle" fontSize="11" fill={SLATE}>
                {r.older ? "Antes" : monthName(r.month, "short")}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
