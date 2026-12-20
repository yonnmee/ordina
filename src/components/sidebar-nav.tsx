"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui";

const ITEMS = [
  { href: "/venta", label: "VENTA", icon: "M4 7h16l-1.5 11a2 2 0 0 1-2 1.7H7.5a2 2 0 0 1-2-1.7L4 7Zm4 0V6a4 4 0 0 1 8 0v1" },
  { href: "/gastos", label: "GASTOS", icon: "M4 7h16v12H4zM4 11h16M8 15h3" },
  { href: "/reporte", label: "REPORTE", icon: "M5 19V11M10 19V5M15 19v-6M20 19V8" },
  {
    href: "/configuracion",
    label: "CONFIGURACIÓN",
    icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z",
  },
];

export function SidebarNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Secciones" className="no-print grid grid-cols-2 gap-2 sm:grid-cols-4 xl:flex xl:flex-col xl:gap-2.5">
      {ITEMS.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "group relative flex items-center justify-center gap-2.5 rounded-2xl border px-2 py-3 text-[11px] tracking-[0.06em] transition-colors sm:text-xs xl:justify-start xl:px-4 xl:py-3.5",
              active
                ? "border-pos-header bg-pos-ice font-semibold text-pos-ink"
                : "border-pos-slate/25 bg-pos-card font-medium text-pos-ink hover:border-pos-header",
            )}
          >
            <svg viewBox="0 0 24 24" className="hidden h-4 w-4 shrink-0 sm:block" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={item.icon} />
            </svg>
            <span className="truncate">{item.label}</span>
            {active && <span aria-hidden className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-pos-header xl:static xl:ml-auto xl:h-2 xl:w-2" />}
          </Link>
        );
      })}
    </nav>
  );
}
