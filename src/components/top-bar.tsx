"use client";

import { Search, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { formatBusinessDate } from "@/lib/time";
import { useBusiness } from "./business-context";
import { LogoutButton } from "./logout-button";
import { useSectionTitle } from "./nav";
import { NewMenu } from "./new-menu";
import { Notifications } from "./notifications";
import { Popover } from "./popover";
import { useShift } from "./shift-context";
import { cx } from "./ui";

/** Vistas que en móvil siguen con sus totales dentro del mismo encabezado blanco. */
const WITH_TOTALS = ["/dashboard", "/transacciones", "/flujo-de-caja"];

/** Móvil: título de la sección. Computadora: crear, buscador, turno, avisos, negocio y usuario. */
export function TopBar() {
  const { business } = useBusiness();
  const title = useSectionTitle();
  const pathname = usePathname();
  const continues = WITH_TOTALS.includes(pathname);
  return (
    <header className={cx("no-print sticky top-0 z-30 border-pos-edge bg-pos-card pt-[env(safe-area-inset-top)] lg:border-b", !continues && "border-b")}>
      <div className="flex h-14 items-center gap-1.5 px-4 sm:px-6 lg:h-16 lg:gap-2">
        <h1 className="min-w-0 flex-1 truncate text-[22px] font-bold text-pos-ink lg:hidden">{title}</h1>
        <div className="hidden flex-1 items-center gap-2.5 lg:flex">
          <NewMenu />
          <QuickSearch />
        </div>
        <ShiftChip />
        <Notifications />
        <p className="hidden border-l border-pos-line pl-4 text-sm font-semibold whitespace-nowrap text-pos-ink lg:block">{business.name}</p>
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
      className="relative w-full max-w-xs"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        router.push(`/transacciones?q=${encodeURIComponent(text.trim())}`);
        setText("");
      }}
    >
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-pos-slate" />
      <input
        aria-label="Buscar en transacciones"
        placeholder="Buscar ventas y gastos"
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="h-10 w-full rounded-lg border border-pos-field bg-pos-card pr-3 pl-9 text-sm placeholder:text-pos-slate focus:border-pos-brand focus:ring-3 focus:ring-pos-brand/15 focus:outline-none"
      />
    </form>
  );
}

function ShiftChip() {
  const { shift, loading, error } = useShift();
  return (
    <Link
      href="/ajustes"
      title={error ?? (shift ? `Turno del ${formatBusinessDate(shift.business_date)}, abrió ${shift.opened_by}` : "Turno")}
      className={cx("flex h-8 shrink-0 items-center gap-2 rounded-full px-3 text-xs font-semibold whitespace-nowrap", shift && !error ? "bg-pos-ok-soft text-pos-ok-ink" : "bg-pos-fill text-pos-slate")}
    >
      <span aria-hidden className={cx("h-2 w-2 rounded-full", shift && !error ? "bg-pos-ok" : "bg-pos-muted")} />
      {loading ? (
        "Cargando…"
      ) : error ? (
        "Sin conexión"
      ) : shift ? (
        <>
          <span className="sr-only min-[360px]:not-sr-only sm:hidden">Abierto</span>
          <span className="hidden sm:inline">Turno abierto</span>
        </>
      ) : (
        "Sin turno"
      )}
    </Link>
  );
}

function UserMenu() {
  const { shift } = useShift();
  const { business } = useBusiness();
  const initial = (shift?.opened_by ?? business.name).trim().charAt(0).toUpperCase();
  return (
    <Popover
      label="Cuenta"
      buttonClassName="flex h-9 w-9 items-center justify-center rounded-full bg-pos-deep text-sm font-semibold text-white"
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
      <LogoutButton className="flex h-11 w-full items-center gap-3 px-4 text-sm font-medium hover:bg-pos-soft" />
    </Popover>
  );
}
