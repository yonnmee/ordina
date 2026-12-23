"use client";

import { useEffect, useState } from "react";
import { PERIODS, periodRange, type Period } from "@/lib/business";
import { api } from "@/lib/client";
import { businessDateToday } from "@/lib/time";
import type { RangeReport } from "@/lib/types";
import { dailyPoints, hourlyPoints, type ChartPoint } from "./charts";
import { cx, inputClass } from "./ui";

/** Reporte de los turnos de un período. `report` es null si no hubo turnos en esas fechas. */
export function usePeriodReport(initial: Period = "month") {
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
  }, [period]);

  return { period, setPeriod, report, loading, error };
}

/** Por hora si es un solo día; por día si es un rango. */
export function reportPoints(report: RangeReport | null): ChartPoint[] {
  if (!report) return [];
  return report.from === report.to ? hourlyPoints(report.hourly) : dailyPoints(report.from, report.to, report.daily);
}

export function PeriodSelect({ value, onChange, className }: { value: Period; onChange: (p: Period) => void; className?: string }) {
  return (
    <select aria-label="Período" value={value} onChange={(e) => onChange(e.target.value as Period)} className={cx(inputClass, "select-field", className)}>
      {PERIODS.map((p) => (
        <option key={p.value} value={p.value}>
          {p.label}
        </option>
      ))}
    </select>
  );
}
