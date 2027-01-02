"use client";

import Link from "next/link";
import type { DgiiProgress } from "@/lib/dgii-steps";
import { businessDateToday } from "@/lib/time";
import { useBusiness } from "../business-context";
import { useGreeting } from "../nav";
import { useApi } from "../use-api";

/** "Martes 29 de diciembre". */
function longDate(date: string): string {
  const text = new Intl.DateTimeFormat("es-DO", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${date}T00:00:00Z`)).replace(",", "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Línea de arriba de Inicio: fecha y saludo, pequeños, y el avance con la DGII. Lo que manda en Inicio es "Vendido hoy"
 * (live.tsx); el buscador de funciones está en la barra de arriba, en todas las pantallas.
 */
export function Hero() {
  const { canManage } = useBusiness();
  const hello = useGreeting();
  return (
    <section aria-label="Saludo" className="no-print flex flex-col gap-2">
      <p className="text-label text-pos-slate">
        <span className="font-semibold text-pos-ink">{hello}</span> · {longDate(businessDateToday())}
      </p>
      {canManage && <DgiiPill />}
    </section>
  );
}

function DgiiPill() {
  const { data, error } = useApi<DgiiProgress>("/api/fiscal/onboarding");
  if (error || !data?.available || data.completed >= data.total) return null;
  return (
    <Link href="/certificacion" className="flex min-h-11 w-fit max-w-full items-center gap-2.5 rounded-full bg-pos-amber-soft px-4 py-2 text-label text-pos-amber-ink transition-colors hover:bg-pos-fill">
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
