"use client";

import { ChartColumn, ClipboardList, Package, Receipt, Settings, ShoppingBag, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoutButton } from "./logout-button";
import { OrdinaLogo, OrdinaMark } from "./logo";
import { SupportButton } from "./support";
import { cx } from "./ui";

type Section = { href: string; label: string; icon: LucideIcon };

const TABS: Section[] = [
  { href: "/venta", label: "Venta", icon: ShoppingBag },
  { href: "/pedidos", label: "Pedidos", icon: ClipboardList },
  { href: "/gastos", label: "Gastos", icon: Receipt },
  { href: "/inventario", label: "Inventario", icon: Package },
  { href: "/reporte", label: "Reporte", icon: ChartColumn },
];
const SECTIONS: Section[] = [...TABS, { href: "/ajustes", label: "Ajustes", icon: Settings }];

const FOOTER_ITEM =
  "flex flex-col items-center gap-1 rounded-2xl px-1 py-2.5 text-[11px] font-medium text-pos-slate transition-colors hover:bg-pos-bg hover:text-pos-ink xl:flex-row xl:gap-3 xl:px-3.5 xl:py-3 xl:text-sm";

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export function useSectionTitle(): string {
  const pathname = usePathname();
  return SECTIONS.find((s) => isActive(pathname, s.href))?.label ?? "Ordina";
}

/** Móvil y tableta: barra inferior fija con las cinco secciones del día a día. */
export function MobileTabBar() {
  const pathname = usePathname();
  return (
    <nav aria-label="Secciones" className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-pos-line bg-pos-card pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="mx-auto grid max-w-xl grid-cols-5 px-1">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cx("flex h-16 flex-col items-center justify-center gap-1 text-[11px] transition-colors", active ? "font-semibold text-pos-ink" : "font-medium text-pos-slate")}
              >
                <span className={cx("flex h-7 w-12 items-center justify-center rounded-full transition-colors", active && "bg-pos-fill")}>
                  <Icon aria-hidden className="h-[22px] w-[22px]" strokeWidth={active ? 2.2 : 1.8} />
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Computadora: menú lateral. Compacto (icono sobre texto) hasta 1280 px y completo desde ahí. */
export function Sidebar() {
  const pathname = usePathname();
  return (
    <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-24 flex-col overflow-y-auto border-r border-pos-line bg-pos-card px-3 py-6 lg:flex xl:w-56 xl:px-4">
      <Link href="/venta" aria-label="Ordina · ir a Venta" className="mb-8 flex justify-center rounded-xl xl:justify-start xl:px-3">
        <OrdinaMark className="h-10 w-10 xl:hidden" />
        <OrdinaLogo className="hidden h-10 w-auto xl:block" />
      </Link>
      <nav aria-label="Secciones" className="flex flex-1 flex-col gap-1">
        {SECTIONS.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex flex-col items-center gap-1 rounded-2xl px-1 py-2.5 text-[11px] transition-colors xl:flex-row xl:gap-3 xl:px-3.5 xl:py-3 xl:text-sm",
                active ? "bg-pos-fill font-semibold text-pos-ink" : "font-medium text-pos-slate hover:bg-pos-bg hover:text-pos-ink",
              )}
            >
              <Icon aria-hidden className="h-5 w-5 shrink-0" strokeWidth={active ? 2.2 : 1.8} />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-4 flex flex-col gap-1">
        <SupportButton className={FOOTER_ITEM} />
        <LogoutButton className={FOOTER_ITEM} />
      </div>
    </aside>
  );
}
