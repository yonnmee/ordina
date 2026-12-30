"use client";

import { Plus, Search } from "lucide-react";
import Link from "next/link";
import type { DgiiProgress } from "@/lib/dgii-steps";
import { businessDateToday } from "@/lib/time";
import { useBusiness } from "../business-context";
import { openCommandSearch } from "../command-search";
import { useGreeting } from "../nav";
import { useApi } from "../use-api";

/** "Martes 29 de diciembre". */
function longDate(date: string): string {
  const text = new Intl.DateTimeFormat("es-DO", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${date}T00:00:00Z`)).replace(",", "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Franja de arriba de Inicio: fecha, saludo, venta nueva, buscador de funciones y avance con la DGII. */
export function Hero() {
  const { canManage } = useBusiness();
  const hello = useGreeting();
  return (
    <section className="brand-band no-print rounded-panel p-4 text-white shadow-hover sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{longDate(businessDateToday())}</p>
          <h2 className="text-title leading-tight font-bold break-words">{hello}</h2>
        </div>
        <Link href="/venta" prefetch className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/80 px-4 text-sm font-semibold hover:bg-white/15 focus-visible:outline-white">
          <Plus aria-hidden className="h-5 w-5" strokeWidth={2.4} /> Nueva venta
        </Link>
      </div>

      <label className="mt-4 flex h-14 cursor-text items-center gap-3 rounded-2xl bg-white px-4 text-pos-navy-2 shadow-card focus-within:ring-3 focus-within:ring-pos-cyan">
        <Search aria-hidden className="h-5 w-5 shrink-0" />
        {/* No guarda lo escrito: abre el buscador de funciones y le pasa la primera letra. */}
        <input
          type="text"
          aria-label="¿Qué quieres hacer?"
          aria-haspopup="dialog"
          placeholder="¿Qué quieres hacer?"
          autoComplete="off"
          onClick={() => openCommandSearch()}
          onInput={(e) => {
            // Se vacía antes de abrir: al cerrar el buscador, el campo vuelve a estar listo.
            const typed = e.currentTarget.value;
            e.currentTarget.value = "";
            if (typed) openCommandSearch(typed);
          }}
          onKeyDown={(e) => {
            // La letra se toma al pulsar la tecla: tras cerrar el buscador, Chrome devuelve el foco sin cursor y no escribe.
            const letter = e.key.length === 1 && e.key !== " " && e.key !== "/" && !e.ctrlKey && !e.metaKey && !e.altKey;
            if (e.key === "Enter" || letter) {
              e.preventDefault();
              openCommandSearch(letter ? e.key : "");
            }
          }}
          className="h-full min-w-0 flex-1 bg-transparent text-base text-pos-navy-2 focus-visible:outline-none! placeholder:text-pos-navy-2"
        />
        <span aria-hidden className="hidden text-sm whitespace-nowrap lg:block">Prueba «gasto», «pedido» o «607»</span>
      </label>
      <p className="mt-2 text-xs lg:hidden">Prueba «gasto», «pedido» o «607»</p>

      {canManage && <DgiiPill />}
    </section>
  );
}

function DgiiPill() {
  const { data, error } = useApi<DgiiProgress>("/api/fiscal/onboarding");
  if (error || !data?.available || data.completed >= data.total) return null;
  return (
    <Link href="/certificacion" className="mt-3 flex min-h-11 w-fit max-w-full items-center gap-2.5 rounded-2xl bg-pos-scrim/45 px-4 py-2 text-sm hover:bg-pos-scrim/60 focus-visible:outline-white">
      <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-pos-warn" />
      <span className="min-w-0">
        La DGII todavía no autoriza tu negocio ·{" "}
        <span className="whitespace-nowrap tabular-nums">
          {data.completed} de {data.total} pasos
        </span>{" "}
        <span className="font-bold whitespace-nowrap underline underline-offset-2">Seguir →</span>
      </span>
    </Link>
  );
}
