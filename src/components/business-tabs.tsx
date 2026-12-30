"use client";

import { formatRD } from "@/lib/money";

/** Móvil: totales de la vista en una línea. Inicio y Ventas ya están en la barra inferior. */
export function BusinessTabs({ income, expenses }: { income: number | null; expenses: number | null }) {
  const show = (cents: number | null) => (cents === null ? "—" : formatRD(cents));
  return (
    <div className="no-print -mx-4 -mt-4 border-b border-pos-edge bg-pos-card sm:-mx-6 md:hidden">
      <p className="flex flex-wrap gap-x-1.5 px-4 pt-1 pb-3 text-[11px] font-semibold min-[360px]:text-xs sm:gap-x-2 sm:px-6 sm:text-[13px]">
        <span className="whitespace-nowrap text-pos-ok-ink">Ingresos <span className="tabular-nums">{show(income)}</span></span>
        <span aria-hidden className="text-pos-muted">•</span>
        <span className="whitespace-nowrap text-pos-rose-ink">Gastos <span className="tabular-nums">{show(expenses)}</span></span>
      </p>
    </div>
  );
}
