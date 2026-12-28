"use client";

import { ChevronDown, Lock, Play, RefreshCw, Search, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { formatBusinessDate } from "@/lib/time";
import { useBusiness } from "./business-context";
import { OrdinaMark } from "./logo";
import { LogoutButton } from "./logout-button";
import { useSectionTitle } from "./nav";
import { NewMenu } from "./new-menu";
import { Notifications } from "./notifications";
import { Popover } from "./popover";
import { useShift } from "./shift-context";
import { ThemeToggle } from "./theme-toggle";
import { SupportButton } from "./support";
import { Alert, Button, cx } from "./ui";

/** Vistas que en móvil siguen con sus totales dentro del mismo encabezado blanco. */
const WITH_TOTALS = ["/dashboard", "/transacciones", "/flujo-de-caja"];

/** Móvil: título de la sección. Tableta y computadora: buscador, crear, conexión y turno, avisos, negocio y usuario. */
export function TopBar() {
  const { business } = useBusiness();
  const title = useSectionTitle();
  const pathname = usePathname();
  const continues = WITH_TOTALS.includes(pathname);
  return (
    <header
      className={cx(
        "no-print sticky top-0 z-30 border-pos-edge bg-pos-card pt-[env(safe-area-inset-top)] md:border-b",
        !continues && "border-b",
      )}
    >
      <div className="mx-auto flex h-15 max-w-[1600px] items-center gap-1 px-4 sm:gap-2 sm:px-6 md:h-topbar md:gap-3 lg:px-8 xl:px-10">
        <OrdinaMark className="hidden h-7 w-7 shrink-0 sm:block md:hidden" />
        <h1 className="min-w-0 flex-1 truncate text-xl font-bold tracking-tight text-pos-ink md:hidden">{title}</h1>
        <div className="hidden min-w-0 flex-1 items-center gap-3 md:flex">
          <QuickSearch />
          <NewMenu />
        </div>
        <StatusChip />
        <Notifications />
        <ThemeToggle />
        <p className="hidden max-w-56 truncate border-l border-pos-field pl-5 text-base font-semibold text-pos-ink lg:block">{business.name}</p>
        <UserMenu />
      </div>
    </header>
  );
}

function QuickSearch() {
  const router = useRouter();
  const [text, setText] = useState("");
  return (
    <form
      role="search"
      className="relative w-full max-w-[30rem]"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        router.push(`/transacciones?q=${encodeURIComponent(text.trim())}`);
        setText("");
      }}
    >
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-pos-link" strokeWidth={2.2} />
      <input
        aria-label="Buscar en transacciones"
        placeholder="Buscar ventas y gastos…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="h-11 w-full rounded-xl border border-pos-edge bg-pos-soft pr-4 pl-12 text-[0.9375rem] transition-[border-color,box-shadow] placeholder:text-pos-slate hover:border-pos-field focus:border-pos-brand focus:ring-3 focus:ring-pos-brand/15 focus:outline-none"
      />
    </form>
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
        "flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full border border-pos-edge px-3 text-[0.8125rem] font-medium whitespace-nowrap text-pos-ink transition-colors hover:border-pos-field md:justify-start md:px-4 md:text-sm",
        shift && online ? "bg-pos-shift" : "bg-pos-fill",
      )}
      button={
        <>
          <span aria-hidden className={cx("h-2.5 w-2.5 rounded-full", online ? "bg-pos-ok" : "bg-pos-expense")} />
          {!online ? (
            "Sin conexión"
          ) : (
            <>
              <span className="hidden xl:inline">En línea</span>
              <span aria-hidden className="hidden h-4 w-px bg-pos-field xl:block" />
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
      <Link href="/flujo-de-caja" className="flex h-11 items-center justify-center border-t border-pos-line text-sm font-medium text-pos-link hover:bg-pos-soft">
        Ver flujo de caja
      </Link>
    </Popover>
  );
}

function UserMenu() {
  const { shift } = useShift();
  const { business } = useBusiness();
  const initial = (shift?.opened_by ?? business.name).trim().charAt(0).toUpperCase();
  return (
    <Popover
      label="Cuenta"
      buttonClassName="flex h-10 w-10 items-center justify-center rounded-full bg-pos-navy text-base font-semibold text-white transition-colors hover:bg-pos-navy-2 md:h-12 md:w-12"
      button={initial}
      panelClassName="top-full right-0 mt-1.5 w-56"
    >
      <div className="border-b border-pos-line px-4 py-3">
        <p className="text-sm font-semibold">{business.name}</p>
        <p className="text-xs text-pos-slate">{shift ? `Turno de ${shift.opened_by}` : "Sin turno abierto"}</p>
      </div>
      <Link href="/ajustes" className="flex h-11 items-center gap-3 px-4 text-sm font-medium hover:bg-pos-soft">
        <Settings aria-hidden className="h-[18px] w-[18px] text-pos-slate" strokeWidth={1.8} />
        Ajustes
      </Link>
      <SupportButton className="flex h-11 w-full items-center gap-3 px-4 text-sm font-medium hover:bg-pos-soft" />
      <LogoutButton className="flex h-11 w-full items-center gap-3 px-4 text-sm font-medium hover:bg-pos-soft" />
    </Popover>
  );
}
