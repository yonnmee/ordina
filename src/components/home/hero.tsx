"use client";

import Link from "next/link";
import type { DgiiProgress } from "@/lib/dgii-steps";
import { businessDateToday } from "@/lib/time";
import { useBusiness } from "../business-context";
import { useGreeting } from "../nav";
import { useShift } from "../shift-context";
import { useApi } from "../use-api";

/** "martes 29 de diciembre" (en minúscula: va después del saludo). */
function longDate(date: string): string {
  return new Intl.DateTimeFormat("es-DO", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${date}T00:00:00Z`)).replace(",", "");
}

/**
 * Saludo de Inicio, solo en teléfono: ahí la barra de arriba lleva el título y no le queda espacio. En tableta y
 * computadora va en esa barra (top-bar.tsx). Sin turno abierto, solo el saludo; con turno, también la fecha.
 */
export function Hero() {
  const hello = useGreeting();
  const { shift } = useShift();
  return (
    <p className="no-print text-label text-pos-slate md:hidden">
      <span className="font-semibold text-pos-ink">{hello}</span>
      {shift && ` · ${longDate(businessDateToday())}`}
    </p>
  );
}

/** Avance con la DGII, debajo de las cifras de Inicio. Solo para quien administra, y solo mientras falten pasos. */
export function DgiiNotice() {
  const { canManage } = useBusiness();
  return canManage ? <DgiiPill /> : null;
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
