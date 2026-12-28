"use client";

import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { PERIODS, periodRange, previousRange, type Period } from "@/lib/business";
import { businessDateToday } from "@/lib/time";
import type { PeriodTotals, RangeReport } from "@/lib/types";
import { dailyPoints, hourlyPoints, type ChartPoint } from "./charts";
import { cx, inputClass } from "./ui";
import { useApi } from "./use-api";

/** Reporte de los turnos de un período. `report` es null si no hubo turnos en esas fechas. Se vuelve a pedir si cambia `reloadKey`. */
export function usePeriodReport(initial: Period = "month", reloadKey?: string) {
  const [period, setPeriod] = useState<Period>(initial);
  const { from, to } = periodRange(period, businessDateToday());
  const { data, loading, error } = useApi<{ report: RangeReport | null }>(`/api/reports?from=${from}&to=${to}`, { keepPrevious: true, reloadKey });
  return { period, setPeriod, report: error ? null : (data?.report ?? null), loading, error };
}

/** Totales del período anterior comparable, o null si no hay (o no se pudieron cargar: solo sirven para la tendencia). */
export function usePreviousTotals(period: Period): PeriodTotals | null {
  const range = previousRange(period, businessDateToday());
  const { data } = useApi<{ report: RangeReport | null }>(range && `/api/reports?from=${range.from}&to=${range.to}`);
  return data?.report?.totals ?? null;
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
