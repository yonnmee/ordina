"use client";

import { useId, useState } from "react";
import { cx } from "../base";
import { useRollingNumber } from "../motion";
import { rd, useDemoSales } from "./demo-sales";

const OPENING_CASH = 1_500_00;
const MORNING_SALES = 2_850_00;
const REACH = 500; // pesos hacia cada lado

/** Cierre de ejemplo: se mueve lo contado y dice si cuadra. Suma lo cobrado en efectivo en la caja de arriba. */
export function ClosingDemo() {
  const { cash } = useDemoSales();
  const [gap, setGap] = useState(-150);
  const id = useId();
  const expected = OPENING_CASH + MORNING_SALES + cash;
  const shownExpected = useRollingNumber(expected) ?? expected;
  const state = gap === 0 ? "Cuadra" : gap < 0 ? `Faltante ${rd(-gap * 100)}` : `Sobrante ${rd(gap * 100)}`;

  return (
    <div className="mt-auto rounded-card border border-pos-edge bg-pos-card p-4 text-sm">
      <dl>
        <Line label="Fondo inicial" value={rd(OPENING_CASH)} />
        <Line label="Ventas en efectivo" value={rd(MORNING_SALES)} />
        {cash > 0 && <Line label="Lo que cobraste arriba" value={rd(cash)} fresh />}
        <Line label="Efectivo esperado en caja" value={rd(shownExpected)} strong />
      </dl>
      <div className="mt-3 border-t border-pos-line pt-3">
        <label htmlFor={id} className="flex items-baseline justify-between gap-3">
          <span className="text-pos-slate">Efectivo contado</span>
          <output htmlFor={id} className="text-lg font-bold whitespace-nowrap text-pos-ink tabular-nums">
            {rd(expected + gap * 100)}
          </output>
        </label>
        <input
          id={id}
          type="range"
          min={-REACH}
          max={REACH}
          step={5}
          value={gap}
          aria-valuetext={`${rd(expected + gap * 100)}. ${state}`}
          // Cerca del punto exacto se pega solo: con el dedo es difícil atinar a RD$ 5.
          onChange={(e) => setGap(Math.abs(Number(e.target.value)) <= 15 && Math.abs(gap) > 15 ? 0 : Number(e.target.value))}
          className="mt-1 block h-11 w-full cursor-grab accent-pos-brand active:cursor-grabbing"
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-pos-slate">Mueve la barra hasta que cuadre</span>
        <span
          key={Math.sign(gap)}
          className={cx("anim-pop rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap tabular-nums", gap === 0 ? "bg-pos-ok-soft text-pos-ok-ink" : gap < 0 ? "bg-pos-rose-soft text-pos-rose-ink" : "bg-pos-amber-soft text-pos-amber-ink")}
        >
          {state}
        </span>
      </div>
    </div>
  );
}

function Line({ label, value, strong, fresh }: { label: string; value: string; strong?: boolean; fresh?: boolean }) {
  return (
    <div className={cx("flex items-baseline justify-between gap-3 py-1", fresh && "anim-line")}>
      <dt className={strong ? "font-semibold text-pos-ink" : "text-pos-slate"}>{label}</dt>
      <dd className={cx("whitespace-nowrap tabular-nums", strong ? "font-bold" : "font-semibold", fresh && "text-pos-ok-ink")}>{value}</dd>
    </div>
  );
}
