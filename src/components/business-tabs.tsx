"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { formatRD } from "@/lib/money";
import { cx } from "./ui";

export const BUSINESS_TABS = [
  { href: "/dashboard", label: "Resumen del negocio", short: "Dashboard" },
  { href: "/transacciones", label: "Transacciones", short: "Transacciones" },
  { href: "/flujo-de-caja", label: "Flujo de caja", short: null },
];

/**
 * Totales en una línea (móvil) y pestañas de Dashboard, Transacciones y Flujo de caja.
 * En móvil son dos pestañas de medio ancho; Flujo de caja se abre desde Más.
 */
export function BusinessTabs({ income, expenses }: { income: number | null; expenses: number | null }) {
  const pathname = usePathname();
  const inTabs = BUSINESS_TABS.some((t) => t.short && t.href === pathname);
  const show = (cents: number | null) => (cents === null ? "—" : formatRD(cents));
  return (
    <div className="no-print -mx-4 -mt-4 border-b border-pos-edge bg-pos-card sm:-mx-6 lg:mx-0 lg:mt-0 lg:bg-transparent">
      <p className="flex flex-wrap gap-x-2 px-4 pt-1 pb-3 text-[11px] min-[360px]:text-[13px] font-semibold tabular-nums sm:px-6 lg:hidden">
        <span className="whitespace-nowrap text-pos-green">Ingresos {show(income)}</span>
        <span aria-hidden className="text-pos-muted">•</span>
        <span className="whitespace-nowrap text-pos-blue">Gastos {show(expenses)}</span>
      </p>
      <nav aria-label="Vistas del negocio" className={cx("grid-cols-2 lg:flex lg:gap-8", inTabs ? "grid" : "hidden")}>
        {BUSINESS_TABS.map((t) => {
          const active = pathname === t.href;
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "-mb-px h-11 items-center justify-center border-b-[3px] text-sm transition-colors",
                t.short ? "flex" : "hidden lg:flex",
                active ? "border-pos-green font-semibold text-pos-ink" : "border-transparent font-medium text-pos-slate hover:text-pos-ink",
              )}
            >
              <span className="lg:hidden">{t.short}</span>
              <span className="hidden lg:inline">{t.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
