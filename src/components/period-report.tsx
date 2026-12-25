"use client";

import { CalendarDays } from "lucide-react";
import { useEffect, useState } from "react";
import { PERIODS, periodRange, previousRange, type Period } from "@/lib/business";
import { api } from "@/lib/client";
import { businessDateToday } from "@/lib/time";
import type { PeriodTotals, RangeReport } from "@/lib/types";
import { dailyPoints, hourlyPoints, type ChartPoint } from "./charts";
import { cx, inputClass } from "./ui";

/** Reporte de los turnos de un período. `report` es null si no hubo turnos en esas fechas. Se vuelve a pedir si cambia `reloadKey`. */
export function usePeriodReport(initial: Period = "month", reloadKey?: string) {
  const [period, setPeriod] = useState<Period>(initial);
  const [report, setReport] = useState<RangeReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true; // al cambiar rápido de período solo cuenta la última respuesta
    const { from, to } = periodRange(period, businessDateToday());
    setLoading(true);
    api<{ report: RangeReport | null }>(`/api/reports?from=${from}&to=${to}`)
      .then((d) => {
        if (!current) return;
        setReport(d.report);
        setError(null);
      })
      .catch((e) => {
        if (!current) return;
        setReport(null);
        setError((e as Error).message);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [period, reloadKey]);

  return { period, setPeriod, report, loading, error };
}

/** Totales del período anterior comparable, o null si no hay (o no se pudieron cargar: solo sirven para la tendencia). */
export function usePreviousTotals(period: Period): PeriodTotals | null {
  const [totals, setTotals] = useState<PeriodTotals | null>(null);
  useEffect(() => {
    let current = true;
    setTotals(null);
    const range = previousRange(period, businessDateToday());
    if (!range) return;
    api<{ report: RangeReport | null }>(`/api/reports?from=${range.from}&to=${range.to}`)
      .then((d) => current && setTotals(d.report?.totals ?? null))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [period]);
  return totals;
}

/** Por hora si es un solo día; por día si es un rango. */
export function reportPoints(report: RangeReport | null): ChartPoint[] {
  if (!report) return [];
  return report.from === report.to ? hourlyPoints(report.hourly) : dailyPoints(report.from, report.to, report.daily);
}

export function PeriodSelect({ value, onChange, className }: { value: Period; onChange: (p: Period) => void; className?: string }) {
  return (
    <div className={cx("relative", className)}>
      <CalendarDays aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-pos-slate" strokeWidth={1.9} />
      <select
        aria-label="Período"
        value={value}
        onChange={(e) => onChange(e.target.value as Period)}
        className={cx(inputClass, "select-field cursor-pointer rounded-2xl border-pos-edge pl-11 font-medium shadow-card sm:h-11 sm:text-[0.9375rem]")}
      >
        {PERIODS.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>
    </div>
  );
}
