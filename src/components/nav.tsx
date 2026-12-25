"use client";

import { ArrowLeftRight, ChartColumn, ChartLine, ClipboardList, LayoutDashboard, LayoutGrid, Menu, Package, Percent, Receipt, Settings, ShoppingBag, Tag, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { greeting } from "@/lib/time";
import { OrdinaLogo, OrdinaMark } from "./logo";
import { useShift } from "./shift-context";
import { cx, Modal } from "./ui";

type Section = { href: string; label: string; icon: LucideIcon };

const HOME: Section = { href: "/dashboard", label: "Inicio", icon: LayoutDashboard };
const TRANSACTIONS: Section = { href: "/transacciones", label: "Transacciones", icon: ArrowLeftRight };
const EXPENSES: Section = { href: "/gastos", label: "Gastos", icon: Receipt };
const SALES: Section = { href: "/venta", label: "Ventas", icon: ShoppingBag };
const CASH_FLOW: Section = { href: "/flujo-de-caja", label: "Flujo de caja", icon: ChartLine };
const REPORTS: Section = { href: "/reporte", label: "Reportes", icon: ChartColumn };
const ORDERS: Section = { href: "/pedidos", label: "Pedidos", icon: ClipboardList };
const CATALOG: Section = { href: "/catalogo", label: "Catálogo", icon: Tag };
const TAXES: Section = { href: "/impuestos", label: "Impuestos", icon: Percent };
const INVENTORY: Section = { href: "/inventario", label: "Inventario", icon: Package };
const SETTINGS: Section = { href: "/ajustes", label: "Ajustes", icon: Settings };

const MAIN = [HOME, ORDERS, CATALOG, TRANSACTIONS, CASH_FLOW, REPORTS];
const OPERATION = [TAXES, INVENTORY, SETTINGS];
const SECTIONS = [...MAIN, ...OPERATION];
/** Fuera del menú: se abren con los botones Venta y Gasto de Inicio (o con "+"). */
const HIDDEN = [SALES, EXPENSES];
/** Barra inferior: lo del día a día. El resto se abre con "Más". */
const TABS = [HOME, ORDERS, CATALOG, REPORTS];
const MORE = SECTIONS.filter((s) => !TABS.includes(s));

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

export function useSectionTitle(): string {
  const pathname = usePathname();
  const hello = useGreeting();
  if (isActive(pathname, HOME.href)) return hello;
  return [...SECTIONS, ...HIDDEN].find((s) => isActive(pathname, s.href))?.label ?? "Ordina";
}

/** "Buenas tardes, Ana": saluda a quien abrió el turno; sin turno abierto, solo el saludo. */
function useGreeting(): string {
  const { shift } = useShift();
  const [text, setText] = useState(() => greeting());
  // La pantalla puede quedar abierta todo el día: el saludo cambia con la hora.
  useEffect(() => {
    const id = setInterval(() => setText(greeting()), 60_000);
    return () => clearInterval(id);
  }, []);
  return shift ? `${text}, ${shift.opened_by}` : text;
}

export function PageTitle() {
  return <h1 className="no-print hidden text-[2rem] leading-tight font-bold tracking-tight text-pos-ink md:block md:truncate md:pr-56">{useSectionTitle()}</h1>;
}

/** Móvil: barra inferior flotante; el resto de las secciones se abre con "Más". */
export function MobileTabBar() {
  const pathname = usePathname();
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [pathname]);
  const inMore = MORE.some((s) => s !== TRANSACTIONS && isActive(pathname, s.href));
  const item = (active: boolean) =>
    cx(
      "relative flex h-15 w-full flex-col items-center justify-center gap-1 rounded-3xl text-[11px] text-pos-navy-2 transition-colors",
      active
        ? "bg-[radial-gradient(closest-side,rgb(255_255_255/0.55),transparent)] font-bold before:absolute before:-top-px before:h-[3px] before:w-9 before:rounded-full before:bg-pos-brand [&_svg]:text-pos-brand"
        : "font-medium",
    );
  return (
    <>
      <nav aria-label="Secciones" className="no-print glass-bar fixed inset-x-2 z-40 mx-auto max-w-xl md:hidden">
        <ul className="grid grid-cols-5 px-1">
          {TABS.map(({ href, label, icon }) => {
            const Icon = href === HOME.href ? LayoutGrid : icon;
            // Transacciones es la segunda pestaña de Inicio en móvil.
            const active = isActive(pathname, href) || (href === HOME.href && isActive(pathname, TRANSACTIONS.href));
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
                  className={cx("flex h-12 items-center gap-3 rounded-xl px-3 text-[15px]", active ? "bg-pos-brand-soft font-semibold text-pos-brand-ink" : "font-medium hover:bg-pos-soft")}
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

const SIDE_ITEM = "flex h-12 shrink-0 items-center gap-4 rounded-xl px-3.5 text-base transition-colors max-lg:justify-center max-lg:px-0";

/** Menú lateral fijo: completo en computadora y solo con iconos en tableta. */
export function Sidebar() {
  const pathname = usePathname();
  const link = ({ href, label, icon: Icon }: Section) => {
    const active = isActive(pathname, href);
    return (
      <Link
        key={href}
        href={href}
        title={label}
        aria-current={active ? "page" : undefined}
        className={cx(SIDE_ITEM, "focus-visible:outline-pos-cyan", active ? "brand-gloss bg-pos-brand font-semibold text-white" : "font-medium text-white/85 hover:bg-white/8 hover:text-white")}
      >
        <Icon aria-hidden className="h-5 w-5 shrink-0" strokeWidth={1.9} />
        <span className="max-lg:sr-only">{label}</span>
      </Link>
    );
  };
  return (
    <aside className="no-print navy-curves fixed inset-y-0 left-0 z-40 hidden w-rail flex-col md:flex lg:w-sidebar">
      <Link href="/dashboard" aria-label="Ordina · ir a Inicio" className="flex h-24 shrink-0 items-center justify-center rounded-xl focus-visible:outline-pos-cyan lg:justify-start lg:px-9">
        <OrdinaLogo className="hidden h-11 w-auto lg:block" />
        <OrdinaMark className="h-10 w-10 lg:hidden" />
      </Link>
      <nav aria-label="Secciones" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 pt-2 pb-6 [scrollbar-width:none] lg:px-5">
        {MAIN.map(link)}
        <hr className="mx-2 mt-4 mb-3 shrink-0 border-white/15" />
        <p className="shrink-0 px-3.5 pb-1.5 text-sm font-medium text-white/60 max-lg:sr-only">Operación</p>
        {OPERATION.map(link)}
      </nav>
    </aside>
  );
}
