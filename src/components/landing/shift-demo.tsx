"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import { formatRD } from "@/lib/money";
import { cx } from "../base";
import { FLOAT, NUM } from "./pieces";

const EXPECTED_CENTS = 1_820_000;
const STEP_CENTS = 10_000;
const ROW = "flex items-center justify-between gap-3 py-3 text-[0.9375rem] max-[23rem]:gap-2 max-[23rem]:text-[0.8125rem]";
const ROUND = "grid size-11 shrink-0 place-items-center rounded-full border border-slate-300 bg-white hover:border-pos-brand hover:text-pos-brand";

/** Turno de ejemplo: al cambiar el efectivo contado, dice si cuadra, falta o sobra. */
export function ShiftDemo() {
  const [counted, setCounted] = useState(EXPECTED_CENTS);
  const diff = counted - EXPECTED_CENTS;
  return (
    <div className="rounded-[2rem] bg-pos-brand p-3 pb-4 sm:p-8">
      <div className={cx("rounded-3xl bg-white p-4 sm:p-7", FLOAT)}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[1.125rem] font-bold">Turno #14 · Caja Principal</p>
          <p role="status" className={cx("rounded-full px-3 py-1 text-[0.9375rem] font-bold", diff === 0 ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-900")}>
            {diff === 0 ? "Cuadrado" : `${diff < 0 ? "Falta" : "Sobra"} ${formatRD(Math.abs(diff), "RD$")}`}
          </p>
        </div>
        <p className="mt-6 text-slate-600">Ventas del día</p>
        <p className={cx(NUM, "text-[1.75rem] leading-tight font-bold sm:text-[2.25rem]")}>RD$ 48,500.00</p>
        <div aria-hidden className="mt-5 mb-3 flex h-3 gap-1 overflow-hidden rounded-full">
          <i className="w-[37.5%] bg-pos-brand" />
          <i className="w-[62.5%] bg-sky-300" />
        </div>
        <div className={ROW}>
          <span className="flex items-center gap-2.5"><i className="size-3 shrink-0 rounded-full bg-pos-brand" />Efectivo en gaveta</span>
          <span className={cx(NUM, "font-semibold")}>RD$ 18,200.00</span>
        </div>
        <div className={cx(ROW, "border-t border-slate-200")}>
          <span className="flex items-center gap-2.5"><i className="size-3 shrink-0 rounded-full bg-sky-300" />Transferencias</span>
          <span className={cx(NUM, "font-semibold")}>RD$ 30,300.00</span>
        </div>
        <div className="mt-3 rounded-2xl bg-slate-50 p-3 sm:p-4">
          <p id="contado" className="font-semibold">Efectivo contado</p>
          <div className="mt-2 flex items-center justify-between gap-2 max-[23rem]:gap-0.5">
            <button type="button" aria-label="Restar RD$ 100" onClick={() => setCounted((c) => Math.max(0, c - STEP_CENTS))} className={ROUND}>
              <Minus aria-hidden className="size-5" />
            </button>
            <output aria-labelledby="contado" className={cx(NUM, "text-[1rem] font-bold max-[23rem]:text-[0.875rem] sm:text-[1.25rem]")}>{formatRD(counted, "RD$")}</output>
            <button type="button" aria-label="Sumar RD$ 100" onClick={() => setCounted((c) => c + STEP_CENTS)} className={ROUND}>
              <Plus aria-hidden className="size-5" />
            </button>
          </div>
        </div>
      </div>
      <p className="mt-4 text-center text-[0.9375rem] font-medium text-white">Cambia el efectivo contado y mira el cuadre. Datos de ejemplo.</p>
    </div>
  );
}
