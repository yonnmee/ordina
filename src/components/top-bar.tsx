"use client";

import { Settings } from "lucide-react";
import Link from "next/link";
import { formatBusinessDate } from "@/lib/time";
import { useSectionTitle } from "./nav";
import { useShift } from "./shift-context";
import { cx } from "./ui";

export function TopBar() {
  const title = useSectionTitle();
  const { shift, loading, error } = useShift();

  return (
    <header className="no-print flex min-w-0 items-center gap-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium text-pos-slate sm:text-sm">Sandra Empanadas</p>
        <h1 className="truncate text-[26px] leading-tight font-bold tracking-tight text-pos-ink sm:text-3xl">{title}</h1>
      </div>

      <Link
        href="/ajustes"
        title={error ?? "Turno activo"}
        className="flex h-10 min-w-0 shrink-0 items-center gap-2 rounded-full border border-pos-line bg-pos-card px-3.5 text-xs font-semibold whitespace-nowrap text-pos-ink shadow-card transition-colors hover:border-pos-slate/50 sm:text-sm"
      >
        <span aria-hidden className={cx("h-2 w-2 rounded-full", shift && !error ? "bg-pos-green" : "bg-pos-slate/50")} />
        {loading ? (
          "Cargando…"
        ) : error ? (
          "Sin conexión"
        ) : shift ? (
          <span>
            <span className="sm:hidden">Abierto</span>
            <span className="hidden sm:inline">Turno abierto</span>
            <span className="hidden font-normal text-pos-slate md:inline">
              {" "}
              · {formatBusinessDate(shift.business_date)} · {shift.opened_by}
            </span>
          </span>
        ) : (
          <span>
            Sin turno<span className="hidden sm:inline"> abierto</span>
          </span>
        )}
      </Link>
      <Link
        href="/ajustes"
        aria-label="Ajustes"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-pos-line bg-pos-card text-pos-ink shadow-card transition-colors hover:border-pos-slate/50 lg:hidden"
      >
        <Settings aria-hidden className="h-5 w-5" strokeWidth={1.8} />
      </Link>
    </header>
  );
}
