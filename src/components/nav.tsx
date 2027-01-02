"use client";

import { ChevronRight, ChevronsLeft, ChevronsRight, ChevronsUpDown, LayoutGrid, Menu, Minus, PanelLeftClose, Plus, ALargeSmall, Settings, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { SIZES } from "@/lib/appearance";
import { CHARGE, HOME, isGroup, MAIN, OPERATIONS, visibleEntries, type NavEntry, type NavGroup, type NavItem } from "@/lib/navigation";
import { greeting } from "@/lib/time";
import { useBusiness } from "./business-context";
import { OrdinaLogo, OrdinaMark } from "./logo";
import { LogoutButton } from "./logout-button";
import { navIcon } from "./nav-icons";
import { Popover } from "./popover";
import { isUnder, useActiveId, useTabClick } from "./nav-state";
import { useShift } from "./shift-context";
import { SupportButton } from "./support";
import { ThemeToggle } from "./theme-toggle";
import { cx } from "./ui";
import { useLayoutPrefs } from "./use-appearance";

const TITLES: [path: string, title: string][] = [
  ["/dashboard", "Inicio"],
  ["/venta", "Cobrar"],
  ["/pedidos", "Pedidos"],
  ["/transacciones", "Transacciones"],
  ["/flujo-de-caja", "Flujo de caja"],
  ["/gastos", "Gastos"],
  ["/catalogo", "Catálogo"],
  ["/inventario", "Inventario"],
  ["/reporte", "Reportes"],
  ["/impuestos", "Impuestos"],
  ["/certificacion", "Certificación DGII"],
  ["/ajustes", "Ajustes"],
];

export function useSectionTitle(): string {
  const pathname = usePathname();
  return TITLES.find(([path]) => isUnder(pathname, path))?.[1] ?? "Ordina";
}

/** "Buenas tardes, Ana": saluda a quien abrió el turno o, sin turno, a la cuenta (el negocio), igual que abajo en el menú. */
export function useGreeting(): string {
  const { shift, loading } = useShift();
  const { business } = useBusiness();
  const [text, setText] = useState(() => greeting());
  // La pantalla puede quedar abierta todo el día: el saludo cambia con la hora.
  useEffect(() => {
    const id = setInterval(() => setText(greeting()), 60_000);
    return () => clearInterval(id);
  }, []);
  // Mientras se consulta el turno no se pone nombre, para que no cambie a la vista.
  return loading ? text : `${text}, ${shift?.opened_by ?? business.name}`;
}

const ROLE_LABEL = { OWNER: "Dueño", ADMIN: "Administrador", CASHIER: "Cajero" } as const;

/** Quién está usando la pantalla: el que abrió el turno o, sin turno, el negocio. */
export function useWho() {
  const { shift } = useShift();
  const { business, role } = useBusiness();
  const name = shift?.opened_by ?? business.name;
  return { name, initial: name.trim().charAt(0).toUpperCase(), role: ROLE_LABEL[role] };
}

/** En Inicio no sale: ahí basta el saludo de la barra de arriba. */
export function PageTitle() {
  const title = useSectionTitle();
  if (usePathname() === HOME.href) return null;
  return <h1 className="no-print hidden text-heading leading-tight font-bold tracking-tight text-pos-ink md:block md:truncate md:pr-56">{title}</h1>;
}

/* ───────────── Piezas compartidas por el menú lateral y el cajón del móvil ───────────── */

/** `drawer`: siempre con texto. `side`: solo el icono salvo en el menú completo (`wide:`). */
type Where = "side" | "drawer";

const ITEM = "group flex min-h-12 w-full shrink-0 items-center rounded-xl text-body transition-colors";
const itemShape = (where: Where) => (where === "drawer" ? "gap-3 px-2" : "justify-center wide:justify-start wide:gap-3 wide:px-2");
const itemTone = (active: boolean) => (active ? "bg-pos-brand-soft font-bold text-pos-brand-ink ring-1 ring-pos-brand-edge ring-inset" : "font-medium text-pos-slate hover:bg-pos-hover hover:text-pos-ink");
const labelShape = (where: Where) => (where === "drawer" ? "min-w-0 flex-1 text-left" : "sr-only wide:not-sr-only wide:min-w-0 wide:flex-1 wide:text-left");

/** El icono en su cuadro: azul lleno en la sección actual. */
function NavIcon({ id, active }: { id: string; active: boolean }) {
  const Icon = navIcon(id);
  return (
    <span
      aria-hidden
      className={cx("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors", active ? "bg-pos-brand text-white" : "bg-pos-soft text-pos-link group-hover:bg-pos-brand-soft")}
    >
      <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
    </span>
  );
}

function NavLink({ item, activeId, where, onDone }: { item: NavItem; activeId: string | null; where: Where; onDone?: () => void }) {
  const tabClick = useTabClick();
  const active = item.id === activeId;
  return (
    <Link
      href={item.href}
      prefetch
      title={where === "side" ? item.label : undefined}
      aria-current={active ? "page" : undefined}
      onClick={(e) => {
        onDone?.();
        tabClick(e, item.href);
      }}
      className={cx(ITEM, itemShape(where), itemTone(active))}
    >
      <NavIcon id={item.id} active={active} />
      <span className={labelShape(where)}>{item.label}</span>
    </Link>
  );
}

/** Las opciones de un desplegable, con la línea fina a la izquierda. `plain`: en el panel flotante. */
function GroupItems({ group, activeId, onDone, plain }: { group: NavGroup; activeId: string | null; onDone?: () => void; plain?: boolean }) {
  const tabClick = useTabClick();
  return (
    <ul className={cx("flex flex-col gap-0.5", !plain && "mt-0.5 ml-6 border-l border-pos-field pl-2")}>
      {group.items.map((item) => {
        const active = item.id === activeId;
        return (
          <li key={item.id}>
            <Link
              href={item.href}
              prefetch
              aria-current={active ? "page" : undefined}
              onClick={(e) => {
                onDone?.();
                tabClick(e, item.href);
              }}
              className={cx("flex min-h-11 items-center rounded-lg px-3 py-1.5 text-sm leading-snug transition-colors", itemTone(active))}
            >
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Menú contraído a iconos: en computadora y tableta los desplegables salen en un panel al lado. */
const isRail = () => !window.matchMedia("(width >= 64rem)").matches || document.documentElement.getAttribute("data-menu") === "icons";

/**
 * Panel flotante junto a un botón del menú contraído. Es `fixed` para que el menú (que se desplaza) no lo recorte, y va
 * justo después de su botón para que con el teclado se entre en él con Tab.
 */
function Flyout({ anchor, label, onClose, children }: { anchor: HTMLElement; label: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const box = panel.current!;
    const at = anchor.getBoundingClientRect();
    box.style.left = `${at.right + 8}px`;
    box.style.top = `${Math.max(8, Math.min(at.top, window.innerHeight - box.offsetHeight - 8))}px`;
    box.querySelector<HTMLElement>("a, button:not(:disabled)")?.focus({ preventScroll: true });
  }, [anchor]);
  useEffect(() => {
    const inside = (target: EventTarget | null) => !!target && (panel.current?.contains(target as Node) || anchor.contains(target as Node));
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close.current();
      anchor.focus();
    };
    const onOutside = (e: Event) => {
      if (!inside(e.target)) close.current();
    };
    const onResize = () => close.current();
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("focusin", onOutside);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("focusin", onOutside);
      window.removeEventListener("resize", onResize);
    };
  }, [anchor]);
  return (
    <div ref={panel} role="group" aria-label={label} className="fixed z-50 max-h-[calc(100dvh-1rem)] w-60 overflow-y-auto rounded-card border border-pos-edge bg-pos-card p-2 text-pos-ink shadow-float">
      <p className="px-3 pt-1 pb-2 text-label font-semibold text-pos-muted">{label}</p>
      {children}
    </div>
  );
}

/** Una lista del menú: enlaces directos y, donde toca, un desplegable (abierto solo si la sección actual está dentro). */
function Entries({ entries, activeId, where, onDone }: { entries: NavEntry[]; activeId: string | null; where: Where; onDone?: () => void }) {
  const { canManage } = useBusiness();
  const visible = visibleEntries(entries, canManage);
  const current = visible.filter(isGroup).find((g) => g.items.some((i) => i.id === activeId))?.id ?? null;
  // Lo elegido a mano vale mientras no se cambie de sección.
  const [picked, setPicked] = useState<{ during: string | null; id: string | null } | null>(null);
  if (picked && picked.during !== current) setPicked(null);
  const open = picked?.during === current ? picked.id : current;
  const [fly, setFly] = useState<{ id: string; anchor: HTMLElement } | null>(null);
  const pathname = usePathname();
  useEffect(() => setFly(null), [pathname]);

  return visible.map((group) => {
    if (!isGroup(group)) return <NavLink key={group.id} item={group} activeId={activeId} where={where} onDone={onDone} />;
    const expanded = open === group.id;
    const flying = fly?.id === group.id;
    const holds = current === group.id;
    return (
      <div key={group.id} className="shrink-0">
        <button
          type="button"
          title={where === "side" ? group.label : undefined}
          aria-expanded={where === "drawer" ? expanded : undefined}
          data-group={group.id}
          onClick={(e) => {
            if (where === "side" && isRail()) return setFly(flying ? null : { id: group.id, anchor: e.currentTarget });
            setPicked({ during: current, id: expanded ? null : group.id });
          }}
          className={cx(
            ITEM,
            itemShape(where),
            "font-medium",
            holds ? "text-pos-brand-ink" : "text-pos-slate hover:text-pos-ink",
            where === "side" && holds && "bg-pos-brand-soft wide:bg-transparent",
            flying ? "bg-pos-soft" : "hover:bg-pos-hover",
          )}
        >
          <NavIcon id={group.id} active={holds} />
          <span className={cx(labelShape(where), "py-1.5 leading-snug", holds && "font-bold")}>{group.label}</span>
          <ChevronRight aria-hidden className={cx("h-4 w-4 shrink-0 text-pos-muted transition-transform", expanded && "rotate-90", where === "side" && "hidden wide:block")} />
        </button>
        {expanded && (
          <div className={where === "side" ? "hidden wide:block" : undefined}>
            <GroupItems group={group} activeId={activeId} onDone={onDone} />
          </div>
        )}
        {flying && (
          <Flyout anchor={fly.anchor} label={group.label} onClose={() => setFly(null)}>
            <GroupItems group={group} activeId={activeId} plain onDone={() => setFly(null)} />
          </Flyout>
        )}
      </div>
    );
  });
}

/** El menú entero: lo del día a día y, tras la línea, "Operaciones". */
function MenuEntries({ activeId, where, onDone }: { activeId: string | null; where: Where; onDone?: () => void }) {
  return (
    <>
      <Entries entries={MAIN} activeId={activeId} where={where} onDone={onDone} />
      <hr className="mx-2 mt-3 mb-2 shrink-0 border-pos-edge" />
      <p className={cx("shrink-0 px-2 pb-1 text-label font-semibold text-pos-muted", where === "side" && "sr-only wide:not-sr-only wide:px-2 wide:pb-1")}>Operaciones</p>
      <Entries entries={OPERATIONS} activeId={activeId} where={where} onDone={onDone} />
    </>
  );
}

/** "Tamaño": agranda o achica toda la interfaz en este dispositivo. */
function SizeControl() {
  const { size, setSize } = useLayoutPrefs();
  const at = SIZES.indexOf(size);
  const step = "flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-pos-edge text-pos-ink transition-colors hover:border-pos-brand disabled:opacity-40";
  return (
    <div className="flex items-center gap-1">
      <button type="button" aria-label="Reducir tamaño" disabled={at <= 0} onClick={() => setSize(SIZES[at - 1])} className={step}>
        <Minus aria-hidden className="h-4 w-4" />
      </button>
      <span aria-live="polite" className="w-12 text-center text-sm font-medium tabular-nums">
        {size}%
      </span>
      <button type="button" aria-label="Aumentar tamaño" disabled={at >= SIZES.length - 1} onClick={() => setSize(SIZES[at + 1])} className={step}>
        <Plus aria-hidden className="h-4 w-4" />
      </button>
    </div>
  );
}

const SizeRow = () => (
  <div className="flex shrink-0 items-center justify-between gap-2 pl-3">
    <span className="text-sm text-pos-muted">Tamaño</span>
    <SizeControl />
  </div>
);

function Avatar({ initial }: { initial: string }) {
  return (
    <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pos-navy text-sm font-semibold text-white">
      {initial}
    </span>
  );
}

/* ───────────── Menú lateral (tableta y computadora) ───────────── */

const HEAD_BUTTON = "h-11 w-11 shrink-0 items-center justify-center rounded-lg text-pos-slate transition-colors hover:bg-pos-hover hover:text-pos-ink";

/** Completo en computadora; franja de iconos en tableta o con "Solo iconos". Se puede ocultar del todo. */
export function Sidebar() {
  const activeId = useActiveId();
  const { setIcons, setHidden } = useLayoutPrefs();
  const who = useWho();
  const { business } = useBusiness();
  const tabClick = useTabClick();
  const [sizeAt, setSizeAt] = useState<HTMLElement | null>(null);
  const Charge = navIcon(CHARGE.id);

  return (
    <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-rail flex-col border-r border-pos-edge bg-pos-card md:flex wide:w-sidebar menu-off:hidden">
      <div className="flex shrink-0 flex-col items-center gap-1 px-2 pt-3 pb-2 wide:h-topbar wide:flex-row wide:gap-0.5 wide:pt-0 wide:pr-2 wide:pb-0 wide:pl-4">
        <Link href={HOME.href} prefetch aria-label="Ordina · ir a Inicio" className="flex shrink-0 items-center rounded-xl wide:mr-auto">
          <OrdinaLogo className="hidden h-9 w-auto wide:block" />
          <OrdinaMark className="h-10 w-10 wide:hidden" />
        </Link>
        <button type="button" aria-label="Solo iconos" title="Solo iconos" onClick={() => setIcons(true)} className={cx(HEAD_BUTTON, "hidden wide:flex")}>
          <ChevronsLeft aria-hidden className="h-[18px] w-[18px]" />
        </button>
        {/* Solo en computadora contraída: en tableta el menú siempre va en iconos. */}
        <button type="button" aria-label="Menú completo" title="Menú completo" onClick={() => setIcons(false)} className={cx(HEAD_BUTTON, "hidden lg:flex wide:hidden")}>
          <ChevronsRight aria-hidden className="h-[18px] w-[18px]" />
        </button>
        <button type="button" aria-label="Ocultar menú" title="Ocultar menú" onClick={() => setHidden(true)} className={cx(HEAD_BUTTON, "flex")}>
          <PanelLeftClose aria-hidden className="h-[18px] w-[18px]" />
        </button>
      </div>

      <nav aria-label="Secciones" className="flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto px-2 pt-1 pb-4 [scrollbar-width:none] wide:px-3">
        <Link
          href={CHARGE.href}
          prefetch
          title={CHARGE.label}
          aria-current={activeId === CHARGE.id ? "page" : undefined}
          onClick={(e) => tabClick(e, CHARGE.href)}
          className={cx(
            "mb-2 flex h-12 shrink-0 items-center justify-center gap-3 rounded-2xl bg-pos-brand text-base font-bold text-white shadow-[0_2px_6px_rgb(8_102_232/0.24)] transition-colors hover:bg-pos-brand-hover wide:h-15",
            activeId === CHARGE.id && "ring-3 ring-pos-brand/30",
          )}
        >
          <Charge aria-hidden className="h-6 w-6 shrink-0" strokeWidth={2} />
          <span className="sr-only wide:not-sr-only">{CHARGE.label}</span>
        </Link>
        <MenuEntries activeId={activeId} where="side" />
        <div className="hidden shrink-0 pt-1 wide:block">
          <SizeRow />
        </div>
        <button type="button" aria-label="Tamaño" title="Tamaño" aria-expanded={!!sizeAt} onClick={(e) => setSizeAt(sizeAt ? null : e.currentTarget)} className={cx(ITEM, "justify-center text-pos-slate hover:bg-pos-hover hover:text-pos-ink wide:hidden")}>
          <ALargeSmall aria-hidden className="h-5 w-5" strokeWidth={1.8} />
        </button>
        {sizeAt && (
          <Flyout anchor={sizeAt} label="Tamaño" onClose={() => setSizeAt(null)}>
            <SizeControl />
          </Flyout>
        )}
      </nav>

      <div className="mx-2 flex shrink-0 flex-col items-center gap-2 border-t border-pos-edge py-3 wide:mx-3 wide:flex-row">
        {/* La cuenta vive solo aquí abajo, junto a Salir: al tocarla, Ajustes y Soporte. */}
        <Popover
          label={`Cuenta de ${business.name}`}
          className="flex min-w-0 justify-center wide:flex-1"
          buttonClassName="flex w-full min-w-0 items-center gap-2 rounded-lg p-0.5 text-left transition-colors hover:bg-pos-hover wide:pr-1.5"
          button={
            <>
              <Avatar initial={who.initial} />
              <span className="sr-only wide:not-sr-only wide:min-w-0 wide:flex-1">
                <span className="block truncate text-sm font-semibold">{who.name}</span>
                <span className="block truncate text-xs text-pos-slate">{who.role}</span>
              </span>
              <ChevronsUpDown aria-hidden className="hidden h-4 w-4 shrink-0 text-pos-slate wide:block" />
            </>
          }
          panelClassName="bottom-full left-0 mb-2 w-56"
        >
          <div className="border-b border-pos-line px-4 py-3">
            <p className="truncate text-sm font-semibold">{business.name}</p>
            <p className="text-xs text-pos-slate">{who.name === business.name ? "Sin turno abierto" : `Turno de ${who.name}`}</p>
          </div>
          <Link href="/ajustes" className="flex h-11 items-center gap-3 px-4 text-sm font-medium hover:bg-pos-hover">
            <Settings aria-hidden className="h-[18px] w-[18px] text-pos-slate" strokeWidth={1.8} />
            Ajustes
          </Link>
          <SupportButton className="flex h-11 w-full items-center gap-3 px-4 text-sm font-medium hover:bg-pos-hover" />
        </Popover>
        <LogoutButton
          label="Salir"
          labelClassName="sr-only wide:not-sr-only"
          className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-pos-edge text-sm font-medium transition-colors hover:border-pos-brand wide:px-3"
        />
      </div>
    </aside>
  );
}

/* ───────────── Móvil: barra inferior y cajón "Más" ───────────── */

type Tab = { id: string; label: string; href: string; icon: LucideIcon };
/** Las tres primeras del menú, con Cobrar al centro; el resto, en "Más". */
const LEFT_TABS: Tab[] = [
  { id: HOME.id, label: "Inicio", href: HOME.href, icon: LayoutGrid },
  { id: "gastos", label: "Gastos", href: "/gastos", icon: navIcon("gastos") },
];
const RIGHT_TABS: Tab[] = [{ id: "pedidos", label: "Pedidos", href: "/pedidos", icon: navIcon("pedidos") }];
const IN_BAR = [...LEFT_TABS, ...RIGHT_TABS, CHARGE].map((t) => t.id);

export function MobileTabBar() {
  const activeId = useActiveId();
  const pathname = usePathname();
  const [more, setMore] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => setMore(false), [pathname]);
  const inMore = activeId !== null && !IN_BAR.includes(activeId);
  const item = (active: boolean) =>
    cx(
      "flex h-15 w-full flex-col items-center justify-center gap-0.5 rounded-2xl text-label transition-colors",
      active ? "font-bold text-pos-brand-ink [&>span]:bg-pos-brand [&>span]:text-white" : "font-medium text-pos-slate",
    );
  const chip = "flex h-7 w-11 items-center justify-center rounded-full transition-colors";
  const tab = ({ id, label, href, icon: Icon }: Tab) => {
    const active = activeId === id;
    return (
      <li key={id}>
        <Link href={href} prefetch aria-current={active ? "page" : undefined} className={item(active)}>
          <span className={chip}>
            <Icon aria-hidden className="h-5 w-5" strokeWidth={active ? 2.2 : 1.8} />
          </span>
          {label}
        </Link>
      </li>
    );
  };
  const Charge = navIcon(CHARGE.id);
  return (
    <>
      <nav aria-label="Secciones principales" className="no-print tab-bar fixed inset-x-2 z-40 mx-auto max-w-xl md:hidden">
        <ul className="grid grid-cols-5 px-1">
          {LEFT_TABS.map(tab)}
          <li>
            <Link
              href={CHARGE.href}
              prefetch
              aria-current={activeId === CHARGE.id ? "page" : undefined}
              // Ya en Venta y con productos, el botón lleva al detalle para cobrar (en el móvil queda debajo del catálogo).
              onClick={(e) => {
                const detail = document.querySelector<HTMLElement>("[data-cobrar]");
                if (!detail || detail.dataset.cobrar === "0") return;
                e.preventDefault();
                detail.scrollIntoView({ block: "start", behavior: "smooth" });
              }}
              className="flex h-15 w-full flex-col items-center justify-end gap-0.5 rounded-2xl pb-2 text-label font-bold text-pos-brand-ink">
              <span
                className={cx(
                  "-mt-6 flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-4 border-pos-card bg-pos-mango text-pos-on-mango shadow-float",
                  activeId === CHARGE.id && "ring-3 ring-pos-mango/50",
                )}
              >
                <Charge aria-hidden className="h-6 w-6" strokeWidth={2} />
              </span>
              {CHARGE.label}
            </Link>
          </li>
          {RIGHT_TABS.map(tab)}
          <li>
            <button type="button" aria-haspopup="dialog" onClick={() => setMore(true)} className={cx("w-full", item(inMore))}>
              <span className={chip}>
                <Menu aria-hidden className="h-5 w-5" strokeWidth={inMore ? 2.2 : 1.8} />
              </span>
              Más
            </button>
          </li>
        </ul>
      </nav>
      <Drawer refDialog={drawer} open={more} onClose={() => setMore(false)} activeId={activeId} />
    </>
  );
}

function Drawer({ refDialog, open, onClose, activeId }: { refDialog: RefObject<HTMLDialogElement | null>; open: boolean; onClose: () => void; activeId: string | null }) {
  const { business } = useBusiness();
  const who = useWho();
  useEffect(() => {
    const d = refDialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, refDialog]);
  return (
    <dialog
      ref={refDialog}
      aria-label="Menú"
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      // Tocar fuera del cajón (el fondo es parte del <dialog>) lo cierra.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="no-print m-0 h-dvh max-h-none w-[min(86vw,20rem)] max-w-none bg-pos-card p-0 text-pos-ink shadow-float backdrop:bg-pos-scrim/45 md:hidden"
    >
      {open && (
        <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
          <div className="flex shrink-0 items-center gap-3 border-b border-pos-edge px-4 py-3">
            <Avatar initial={business.name.trim().charAt(0).toUpperCase()} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{business.name}</p>
              <p className="truncate text-xs text-pos-slate">{who.name === business.name ? who.role : `${who.name} · ${who.role}`}</p>
            </div>
            <button type="button" aria-label="Cerrar menú" onClick={onClose} className={cx(HEAD_BUTTON, "flex")}>
              <X aria-hidden className="h-5 w-5" />
            </button>
          </div>
          <nav aria-label="Secciones" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3 py-3">
            <MenuEntries activeId={activeId} where="drawer" onDone={onClose} />
            <hr className="mx-2 my-2 shrink-0 border-pos-edge" />
            <SupportButton className={cx(ITEM, "gap-3 px-3 font-medium text-pos-slate hover:bg-pos-hover")} />
            <SizeRow />
            <div className="flex shrink-0 items-center justify-between pl-3">
              <span className="text-sm text-pos-muted">Modo oscuro</span>
              <ThemeToggle />
            </div>
            <LogoutButton label="Salir" className={cx(ITEM, "gap-3 px-3 font-medium text-pos-slate hover:bg-pos-hover")} />
          </nav>
        </div>
      )}
    </dialog>
  );
}
