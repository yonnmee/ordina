"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { formatRD } from "@/lib/money";
import { cx } from "./ui";

const TABS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/transacciones", label: "Transacciones" },
];

/**
 * Móvil: totales en una línea y pestañas de Dashboard y Transacciones.
 * En pantallas más grandes no hacen falta: esas vistas están en el menú lateral.
 */
export function BusinessTabs({ income, expenses }: { income: number | null; expenses: number | null }) {
  const pathname = usePathname();
  const inTabs = TABS.some((t) => t.href === pathname);
  const show = (cents: number | null) => (cents === null ? "—" : formatRD(cents));
  return (
    <div className="no-print -mx-4 -mt-4 border-b border-pos-edge bg-pos-card sm:-mx-6 md:hidden">
      <p className="flex flex-wrap gap-x-1.5 px-4 sm:gap-x-2 pt-1 pb-3 text-[11px] font-semibold min-[360px]:text-xs sm:text-[13px] sm:px-6">
        <span className="whitespace-nowrap text-pos-ok-ink">Ingresos <span className="tabular-nums">{show(income)}</span></span>
        <span aria-hidden className="text-pos-muted">•</span>
        <span className="whitespace-nowrap text-pos-rose-ink">Gastos <span className="tabular-nums">{show(expenses)}</span></span>
      </p>
      <nav aria-label="Vistas del negocio" className={cx("grid-cols-2", inTabs ? "grid" : "hidden")}>
        {TABS.map((t) => {
          const active = pathname === t.href;
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "-mb-px flex h-11 items-center justify-center border-b-[3px] text-sm transition-colors",
                active ? "border-pos-brand font-semibold text-pos-ink" : "border-transparent font-medium text-pos-slate hover:text-pos-ink",
              )}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
