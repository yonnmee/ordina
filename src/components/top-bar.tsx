"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/client";
import { formatBusinessDate } from "@/lib/time";
import { useShift } from "./shift-context";

export function OrdinaMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect x="2" y="2" width="28" height="28" rx="9" fill="none" stroke="#ADEEFC" strokeWidth="2.5" />
      <circle cx="16" cy="16" r="6" fill="none" stroke="#ADEEFC" strokeWidth="2.5" />
      <circle cx="16" cy="16" r="1.8" fill="#ADEEFC" />
    </svg>
  );
}

export function TopBar() {
  const { shift, loading, error } = useShift();
  const [leaving, setLeaving] = useState(false);

  return (
    <header className="no-print flex h-16 items-center gap-2 rounded-2xl bg-pos-header px-3 sm:gap-3 sm:px-5">
      <div className="flex min-w-0 shrink-0 items-center gap-2 sm:flex-1 sm:gap-2.5">
        <OrdinaMark className="h-6 w-6 sm:h-7 sm:w-7" />
        <span className="text-sm font-bold tracking-[0.14em] text-pos-ice sm:text-lg sm:tracking-[0.18em]">ORDINA</span>
      </div>

      <p className="hidden flex-1 text-center text-base font-semibold text-white md:block">Sandra Empanadas</p>

      <div className="flex min-w-0 flex-1 items-center justify-end gap-1 sm:gap-2">
        <Link
          href="/configuracion"
          title="Turno activo"
          className="flex min-w-0 items-center gap-2 rounded-xl border border-white/20 px-2.5 py-1.5 text-xs text-white transition-colors hover:border-pos-ice sm:px-3"
        >
          <span
            aria-hidden
            className={
              shift
                ? "h-2 w-2 rounded-full bg-pos-ice"
                : "h-2 w-2 rounded-full border border-white/70 bg-transparent"
            }
          />
          {loading ? (
            <span>Cargando…</span>
          ) : error ? (
            <span className="font-semibold whitespace-nowrap" title={error}>
              Sin conexión
            </span>
          ) : shift ? (
            <span className="whitespace-nowrap">
              <span className="font-semibold">
                <span className="sm:hidden">Abierto</span>
                <span className="hidden sm:inline">Turno abierto</span>
              </span>
              <span className="hidden lg:inline">
                {" "}
                · {formatBusinessDate(shift.business_date)} · {shift.opened_by}
              </span>
            </span>
          ) : (
            <span className="font-semibold whitespace-nowrap">
              Sin turno<span className="hidden sm:inline"> abierto</span>
            </span>
          )}
        </Link>
        <button
          type="button"
          disabled={leaving}
          onClick={async () => {
            setLeaving(true);
            await api("/api/admin/logout", { method: "POST" }).catch(() => {});
            window.location.href = "/login";
          }}
          className="rounded-xl px-2 py-1.5 text-xs font-medium whitespace-nowrap text-white transition-colors hover:bg-white/10 sm:px-3"
        >
          <span className="sm:hidden">Salir</span>
          <span className="hidden sm:inline">Cerrar sesión</span>
        </button>
      </div>
    </header>
  );
}
