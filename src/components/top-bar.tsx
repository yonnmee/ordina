"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/client";
import { formatBusinessDate } from "@/lib/time";
import { useBusiness } from "./business-context";
import { useShift } from "./shift-context";

/** Logo de Ordina (marca completa). Archivo: public/ordina-logo.png */
export function OrdinaLogo({ className = "h-10 w-auto" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/ordina-logo.png" alt="Ordina" width={678} height={209} className={className} />;
}

/** Solo la "O" del logo, para espacios pequeños. Archivo: public/ordina-mark.png */
export function OrdinaMark({ className = "h-8 w-8" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/ordina-mark.png" alt="Ordina" width={256} height={256} className={className} />;
}

export function TopBar() {
  const { shift, loading, error } = useShift();
  const { business } = useBusiness();
  const [leaving, setLeaving] = useState(false);

  return (
    <header className="no-print flex h-14 min-w-0 items-center gap-2 rounded-2xl bg-pos-header px-3 sm:h-16 sm:gap-3 sm:px-5">
      <p className="hidden min-w-0 flex-1 truncate text-center text-lg font-bold tracking-wide text-white sm:block md:text-xl xl:text-2xl">{business.name}</p>

      <div className="flex min-w-0 flex-1 items-center justify-end gap-1 sm:flex-none sm:gap-2">
        <Link
          href="/ajustes"
          title="Turno activo"
          className="flex min-w-0 items-center gap-2 rounded-xl border border-white/20 px-2.5 py-1.5 text-xs text-white transition-colors hover:border-pos-ice sm:px-3"
        >
          <span
            aria-hidden
            className={
              shift
                ? "h-2 w-2 rounded-full bg-pos-green"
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
            await api("/api/auth/logout", { method: "POST" }).catch(() => {});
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
