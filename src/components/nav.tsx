"use client";

import { ArrowLeftRight, ChartColumn, ClipboardList, LayoutDashboard, Menu, Package, Receipt, Settings, ShoppingBag, Waves, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LogoutButton } from "./logout-button";
import { OrdinaMark } from "./logo";
import { NewMenu } from "./new-menu";
import { SupportButton } from "./support";
import { cx, Modal } from "./ui";

type Section = { href: string; label: string; icon: LucideIcon };

const DASHBOARD: Section = { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard };
const TRANSACTIONS: Section = { href: "/transacciones", label: "Transacciones", icon: ArrowLeftRight };
const EXPENSES: Section = { href: "/gastos", label: "Gastos", icon: Receipt };
const SALES: Section = { href: "/venta", label: "Ventas", icon: ShoppingBag };
const CASH_FLOW: Section = { href: "/flujo-de-caja", label: "Flujo de caja", icon: Waves };
const REPORTS: Section = { href: "/reporte", label: "Reportes", icon: ChartColumn };
const ORDERS: Section = { href: "/pedidos", label: "Pedidos", icon: ClipboardList };
const INVENTORY: Section = { href: "/inventario", label: "Inventario", icon: Package };
const SETTINGS: Section = { href: "/ajustes", label: "Ajustes", icon: Settings };

const MAIN = [DASHBOARD, TRANSACTIONS, EXPENSES, SALES, CASH_FLOW, REPORTS];
const OPERATION = [ORDERS, INVENTORY, SETTINGS];
const SECTIONS = [...MAIN, ...OPERATION];
/** Barra inferior: lo del día a día. El resto se abre con "Más". */
const TABS = [DASHBOARD, SALES, ORDERS, EXPENSES];
const MORE = SECTIONS.filter((s) => !TABS.includes(s));

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export function useSectionTitle(): string {
  const pathname = usePathname();
  return SECTIONS.find((s) => isActive(pathname, s.href))?.label ?? "Ordina";
}

export function PageTitle() {
  return <h1 className="no-print hidden text-[22px] leading-tight font-bold text-pos-ink lg:block">{useSectionTitle()}</h1>;
}

/** Móvil y tableta: barra inferior fija. */
export function MobileTabBar() {
  const pathname = usePathname();
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [pathname]);
  const inMore = MORE.some((s) => s !== TRANSACTIONS && isActive(pathname, s.href));
  const item = (active: boolean) =>
    cx("flex h-15 w-full flex-col items-center justify-center gap-1 text-[11px] transition-colors", active ? "font-semibold text-pos-green-ink" : "font-medium text-pos-slate");
  return (
    <>
      <nav aria-label="Secciones" className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-pos-edge bg-pos-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="mx-auto grid max-w-xl grid-cols-5 px-1">
          {TABS.map(({ href, label, icon: Icon }) => {
            // Transacciones es la segunda pestaña de Dashboard en móvil.
            const active = isActive(pathname, href) || (href === DASHBOARD.href && isActive(pathname, TRANSACTIONS.href));
            return (
              <li key={href}>
                <Link href={href} aria-current={isActive(pathname, href) ? "page" : undefined} className={item(active)}>
                  <Icon aria-hidden className="h-[22px] w-[22px]" strokeWidth={active ? 2.2 : 1.8} />
                  {label}
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" aria-haspopup="dialog" onClick={() => setMore(true)} className={item(inMore)}>
              <Menu aria-hidden className="h-[22px] w-[22px]" strokeWidth={inMore ? 2.2 : 1.8} />
              Más
            </button>
          </li>
        </ul>
      </nav>
      <Modal open={more} title="Más" onClose={() => setMore(false)}>
        <ul className="-mx-2 flex flex-col">
          {MORE.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMore(false)}
                  className={cx("flex h-12 items-center gap-3 rounded-xl px-3 text-[15px]", active ? "bg-pos-green-soft font-semibold text-pos-green-ink" : "font-medium hover:bg-pos-soft")}
                >
                  <Icon aria-hidden className="h-5 w-5" strokeWidth={1.8} />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </Modal>
    </>
  );
}

const SIDE_ITEM = "relative flex h-10 items-center gap-3 px-5 text-sm transition-colors";
const SIDE_IDLE = "font-medium text-pos-side-text hover:bg-pos-side-active";

/** Computadora: menú lateral fijo de 220 px. */
export function Sidebar() {
  const pathname = usePathname();
  const link = ({ href, label, icon: Icon }: Section) => {
    const active = isActive(pathname, href);
    return (
      <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cx(SIDE_ITEM, active ? "bg-pos-side-active font-semibold text-white" : SIDE_IDLE)}>
        {active && <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-pos-green" />}
        <Icon aria-hidden className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
        {label}
      </Link>
    );
  };
  return (
    <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-[220px] flex-col bg-pos-side lg:flex">
      <Link href="/dashboard" aria-label="Ordina · ir a Dashboard" className="flex h-14 shrink-0 items-center gap-2.5 px-5 text-lg font-bold text-white">
        <OrdinaMark className="h-7 w-7" />
        Ordina
      </Link>
      <div className="shrink-0 px-4 pt-3 pb-4">
        <NewMenu />
      </div>
      <nav aria-label="Secciones" className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {MAIN.map(link)}
        <hr className="mx-5 my-3 shrink-0 border-white/15" />
        {OPERATION.map(link)}
      </nav>
      <div className="shrink-0 border-t border-white/15 py-2">
        <SupportButton className={cx(SIDE_ITEM, SIDE_IDLE, "w-full")} />
        <LogoutButton className={cx(SIDE_ITEM, SIDE_IDLE, "w-full")} />
      </div>
    </aside>
  );
}
