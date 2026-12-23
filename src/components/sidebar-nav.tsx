"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cx } from "./ui";

const ITEMS = [
  { href: "/dashboard", label: "INICIO", icon: "M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4v-5H9v5H5a1 1 0 0 1-1-1v-7.5Z" },
  { href: "/venta", label: "VENTA", icon: "M4 7h16l-1.5 11a2 2 0 0 1-2 1.7H7.5a2 2 0 0 1-2-1.7L4 7Zm4 0V6a4 4 0 0 1 8 0v1" },
  { href: "/gastos", label: "GASTOS", icon: "M4 7h16v12H4zM4 11h16M8 15h3" },
  { href: "/pedidos", label: "PEDIDOS", icon: "M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1ZM8 5H6a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2M9 11h6M9 15h4" },
  { href: "/catalogo", label: "CATÁLOGO", icon: "M4 6h16M4 12h16M4 18h10M18 16l2 2 3-3" },
  { href: "/inventario", label: "INVENTARIO", icon: "M12 3 4 7v10l8 4 8-4V7l-8-4Zm0 0v0M4 7l8 4 8-4M12 11v10" },
  { href: "/reporte", label: "REPORTE", icon: "M5 19V11M10 19V5M15 19v-6M20 19V8" },
  {
    href: "/ajustes",
    label: "AJUSTES",
    icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z",
  },
];

function Icon({ d, className }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

export function SidebarNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const current = ITEMS.find((i) => isActive(i.href));

  // Al cambiar de sección se cierra el menú.
  useEffect(() => setOpen(false), [pathname]);

  // Cerrar con Escape o tocando fuera.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <>
      {/* Móvil: menú hamburguesa desplegable */}
      <div ref={wrapRef} className="no-print relative sm:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="menu-secciones"
          onClick={() => setOpen((v) => !v)}
          className="flex h-12 w-full items-center gap-3 rounded-2xl border border-pos-line bg-pos-card px-4 text-sm font-semibold tracking-[0.06em] text-pos-ink transition-colors hover:border-pos-blue"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
          <span className="sr-only">{open ? "Cerrar menú" : "Abrir menú"} · </span>
          <span className="flex-1 truncate text-left">{current?.label ?? "MENÚ"}</span>
          <svg viewBox="0 0 24 24" className={cx("h-4 w-4 shrink-0 text-pos-slate transition-transform", open && "rotate-180")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        {open && (
          <nav
            id="menu-secciones"
            aria-label="Secciones"
            className="absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-pos-line bg-pos-card shadow-lg"
          >
            <ul className="divide-y divide-pos-line">
              {ITEMS.map((item) => {
                const active = isActive(item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setOpen(false)}
                      className={cx(
                        "flex items-center gap-3 px-4 py-3.5 text-sm tracking-[0.06em] text-pos-ink transition-colors",
                        active ? "bg-pos-ice font-semibold" : "font-medium hover:bg-pos-bg",
                      )}
                    >
                      <Icon d={item.icon} className="h-4 w-4 shrink-0" />
                      <span className="flex-1">{item.label}</span>
                      {active && <span aria-hidden className="h-2 w-2 rounded-full bg-pos-blue" />}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </div>

      {/* Tableta y computadora: botones visibles */}
      <nav aria-label="Secciones" className="no-print hidden gap-2 sm:grid sm:grid-cols-4 lg:grid-cols-8 xl:flex xl:flex-col xl:gap-2.5">
        {ITEMS.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "group relative flex items-center justify-center gap-2.5 rounded-2xl border px-2 py-3 text-[11px] tracking-[0.06em] transition-colors sm:text-xs xl:justify-start xl:px-4 xl:py-3.5",
                active
                  ? "border-pos-cyan bg-pos-ice font-semibold text-pos-ink"
                  : "border-pos-line bg-pos-card font-medium text-pos-ink hover:border-pos-blue",
              )}
            >
              <Icon d={item.icon} className="hidden h-4 w-4 shrink-0 lg:block" />
              <span className="truncate">{item.label}</span>
              {active && <span aria-hidden className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-pos-blue xl:static xl:ml-auto xl:h-2 xl:w-2" />}
            </Link>
          );
        })}
      </nav>
    </>
  );
}
