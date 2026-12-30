"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui";

const TABS = [
  { href: "/reporte", label: "Resumen" },
  { href: "/transacciones", label: "Transacciones" },
];

/** Las dos pantallas de Reportes: el resumen por turno o fechas, y la lista de ventas y gastos. */
export function ReportesTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Secciones de reportes" className="no-print sm:w-80">
      <ul className="flex rounded-full border border-pos-edge bg-pos-soft p-0.5">
        {TABS.map(({ href, label }) => {
          const active = pathname === href;
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                prefetch
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex h-10 items-center justify-center rounded-full px-3.5 text-sm transition-colors sm:h-9",
                  active ? "bg-pos-brand font-semibold text-white shadow-[0_1px_4px_rgb(8_102_232/0.3)]" : "font-medium text-pos-slate hover:text-pos-brand-ink",
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
