"use client";

import { ChevronDown, Lock, PanelLeftOpen, Play, RefreshCw, Search } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { formatBusinessDate } from "@/lib/time";
import { openCommandSearch, useSearchShortcut } from "./command-search";
import { OrdinaMark } from "./logo";
import { useGreeting, useSectionTitle } from "./nav";
import { NewMenu } from "./new-menu";
import { Notifications } from "./notifications";
import { Popover } from "./popover";
import { useShift } from "./shift-context";
import { ThemeToggle } from "./theme-toggle";
import { refreshApi } from "./use-api";
import { useLayoutPrefs } from "./use-appearance";
import { Alert, Button, cx } from "./ui";

/** Vistas que en móvil siguen con sus totales dentro del mismo encabezado blanco. */
const WITH_TOTALS = ["/dashboard", "/transacciones", "/flujo-de-caja"];

/** Móvil: título, turno, buscar y avisos. Tableta y computadora: saludo, turno, actualizar, buscar, tema, avisos y crear (la cuenta va abajo en el menú lateral). */
export function TopBar() {
  const title = useSectionTitle();
  const hello = useGreeting();
  const pathname = usePathname();
  const { setHidden } = useLayoutPrefs();
  const continues = WITH_TOTALS.includes(pathname);
  return (
    <header
      className={cx(
        "glass-bar no-print sticky top-0 z-30 border-pos-edge pt-[env(safe-area-inset-top)] md:border-b",
        !continues && "border-b",
      )}
    >
      <div className="mx-auto flex h-15 max-w-[1600px] items-center gap-1 px-4 sm:gap-2 sm:px-6 md:h-topbar md:px-4 lg:px-5 xl:gap-3 xl:px-6">
        <OrdinaMark className="hidden h-7 w-7 shrink-0 sm:block md:hidden" />
        <h1 className="line-clamp-2 min-w-0 flex-1 text-lg leading-tight font-bold tracking-tight text-pos-ink min-[400px]:text-xl md:hidden">{title}</h1>
        <div className="hidden min-w-0 flex-1 items-center gap-2 md:flex">
          {/* Con el menú oculto, su botón para volver. */}
          <button
            type="button"
            aria-label="Mostrar menú"
            title="Mostrar menú"
            onClick={() => setHidden(false)}
            className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-pos-edge text-pos-ink transition-colors hover:border-pos-brand menu-off:flex"
          >
            <PanelLeftOpen aria-hidden className="h-5 w-5" strokeWidth={1.8} />
          </button>
          <p title={hello} className="min-w-0 truncate text-body font-semibold text-pos-ink">
            {hello}
          </p>
        </div>
        <StatusChip />
        <RefreshButton />
        <SearchButton />
        <div className="hidden md:block">
          <ThemeToggle />
        </div>
        <Notifications />
        <div className="hidden md:block">
          <NewMenu />
        </div>
      </div>
    </header>
  );
}

/** Vuelve a leer del servidor lo que hay en pantalla, el turno y los datos del negocio. */
function RefreshButton() {
  const { refresh } = useShift();
  const router = useRouter();
  const [reading, setReading] = useState(false);
  const [rendering, startTransition] = useTransition();
  const busy = reading || rendering;
  return (
    <button
      type="button"
      aria-label="Actualizar"
      title="Actualizar"
      aria-busy={busy}
      disabled={busy}
      onClick={async () => {
        setReading(true);
        startTransition(() => router.refresh());
        try {
          await Promise.all([refreshApi(), refresh()]);
        } finally {
          setReading(false);
        }
      }}
      className="hidden h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-pos-edge px-3 text-sm font-medium text-pos-ink transition-colors hover:border-pos-brand md:flex"
    >
      <RefreshCw aria-hidden className={cx("h-[18px] w-[18px]", busy && "animate-spin")} strokeWidth={1.8} />
      <span className="hidden xl:inline">Actualizar</span>
    </button>
  );
}

function SearchButton() {
  const shortcut = useSearchShortcut();
  return (
    <button
      type="button"
      aria-label="Buscar"
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K /"
      title={`Buscar (${shortcut})`}
      onClick={() => openCommandSearch()}
      className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full text-pos-ink transition-colors hover:bg-pos-fill hover:text-pos-link xl:border xl:border-pos-edge xl:px-3"
    >
      <Search aria-hidden className="h-[22px] w-[22px] xl:h-[18px] xl:w-[18px]" strokeWidth={1.8} />
      <kbd aria-hidden className="hidden font-sans text-xs text-pos-slate xl:inline">
        {shortcut}
      </kbd>
    </button>
  );
}

function watchConnection(notify: () => void) {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
}

/** Conexión real del navegador: cambia sola al perder o recuperar internet. */
function useOnline(): boolean {
  return useSyncExternalStore(
    watchConnection,
    () => navigator.onLine,
    () => true,
  );
}

/** Conexión y turno en una sola píldora. En móvil solo cabe el turno. Al tocarla: abrir o cerrar turno. */
function StatusChip() {
  const { shift, loading, error, refresh } = useShift();
  const online = useOnline() && !error;
  const label = loading ? "Cargando…" : shift ? "Turno abierto" : "Sin turno";
  const state = loading ? "Turno: cargando" : error ? "Turno: no se pudo consultar" : shift ? "Turno abierto" : "Sin turno abierto";
  const action = shift
    ? { href: "/reporte?turno=cerrar", text: "Cerrar turno", icon: Lock }
    : { href: "/flujo-de-caja?turno=abrir", text: "Abrir turno", icon: Play };
  return (
    <Popover
      label={online || error ? state : `Sin conexión. ${state}`}
      buttonClassName={cx(
        "flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full border border-pos-edge px-3 text-label font-medium whitespace-nowrap text-pos-ink transition-colors hover:border-pos-field xl:px-4 xl:text-sm",
        shift && online ? "bg-pos-shift" : "bg-pos-fill",
      )}
      button={
        <>
          <span aria-hidden className={cx("h-2.5 w-2.5 rounded-full", online ? "bg-pos-ok" : "bg-pos-expense")} />
          {!online ? (
            "Sin conexión"
          ) : (
            <>
              <span className="hidden 2xl:inline">En línea</span>
              <span aria-hidden className="hidden h-4 w-px bg-pos-field 2xl:block" />
              <span className={cx("max-sm:sr-only", !shift && "text-pos-slate")}>{label}</span>
              {/* Con el turno abierto, en teléfonos angostos basta el punto: así cabe el título junto a los botones. */}
              <span aria-hidden className={cx("hidden sm:hidden", shift ? "min-[400px]:inline" : "min-[360px]:inline")}>
                {loading ? "…" : shift ? "Abierto" : "Sin turno"}
              </span>
            </>
          )}
          <ChevronDown aria-hidden className="hidden h-4 w-4 text-pos-slate xl:block" />
        </>
      }
      // En teléfono la píldora no está pegada al borde: el panel se corre a la derecha para no salirse.
      panelClassName="top-full right-0 mt-1.5 w-60 max-sm:-right-22"
    >
      {loading ? (
        <p className="px-4 py-3 text-sm text-pos-slate">Cargando…</p>
      ) : error ? (
        <div className="flex flex-col gap-3 p-4">
          <Alert tone="error">No se pudo consultar el turno. Revisa la conexión.</Alert>
          <Button variant="soft" onClick={() => refresh()}>
            <RefreshCw aria-hidden /> Reintentar
          </Button>
        </div>
      ) : (
        <>
          <p className="border-b border-pos-line px-4 py-3 text-sm font-semibold">
            {shift ? `Turno del ${formatBusinessDate(shift.business_date)}, abrió ${shift.opened_by}` : "Sin turno abierto"}
          </p>
          <div className="p-3">
            <Link
              href={action.href}
              className="flex h-11 items-center justify-center gap-2 rounded-xl bg-pos-brand text-sm font-semibold text-white transition-colors hover:bg-pos-brand-hover"
            >
              <action.icon aria-hidden className="h-4 w-4" />
              {action.text}
            </Link>
          </div>
        </>
      )}
      <Link href="/flujo-de-caja" className="flex h-11 items-center justify-center border-t border-pos-line text-sm font-medium text-pos-link hover:bg-pos-hover">
        Ver flujo de caja
      </Link>
    </Popover>
  );
}
