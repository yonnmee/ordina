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
  const { shift, loading } = useShift();
  const [leaving, setLeaving] = useState(false);

  return (
    <header className="no-print flex h-16 items-center gap-3 rounded-2xl bg-pos-header px-4 sm:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <OrdinaMark />
        <span className="text-lg font-bold tracking-[0.18em] text-pos-ice">ORDINA</span>
      </div>

      <p className="hidden flex-1 text-center text-base font-semibold text-white md:block">Sandra Empanadas</p>

      <div className="flex flex-1 items-center justify-end gap-2">
        <Link
          href="/configuracion"
          title="Turno activo"
          className="flex items-center gap-2 rounded-xl border border-white/20 px-3 py-1.5 text-xs text-white transition-colors hover:border-pos-ice"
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
          ) : shift ? (
            <span className="whitespace-nowrap">
              <span className="font-semibold">Turno abierto</span>
              <span className="hidden lg:inline">
                {" "}
                · {formatBusinessDate(shift.business_date)} · {shift.opened_by}
              </span>
            </span>
          ) : (
            <span className="font-semibold whitespace-nowrap">Sin turno abierto</span>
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
          className="rounded-xl px-3 py-1.5 text-xs font-medium whitespace-nowrap text-white transition-colors hover:bg-white/10"
        >
          Cerrar sesión
        </button>
      </div>
    </header>
  );
}
