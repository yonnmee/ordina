"use client";

import { BusinessTabs } from "./business-tabs";
import { GettingStarted } from "./getting-started";
import { Attention } from "./home/attention";
import { Details } from "./home/details";
import { Hero } from "./home/hero";
import { LiveSection } from "./home/live";
import { RecentSales } from "./home/recent-sales";
import { Shortcuts } from "./home/shortcuts";
import { usePeriodReport } from "./period-report";

export function DashboardView() {
  // El período se elige en "Más detalles"; los totales de arriba en el teléfono siguen ese mismo período.
  const periodReport = usePeriodReport();
  const { report, loading, error } = periodReport;
  // Sin turnos en el período el reporte llega vacío: eso es cero, no "sin dato".
  const known = !!report || (!loading && !error);
  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <BusinessTabs income={known ? (report?.totals.sales_total_cents ?? 0) : null} expenses={known ? (report?.totals.expenses_total_cents ?? 0) : null} />
      <Hero />
      <GettingStarted />
      <Shortcuts />
      <LiveSection />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5 xl:grid-cols-3">
        <Attention />
        <RecentSales className="xl:col-span-2" />
      </div>
      <Details periodReport={periodReport} />
    </div>
  );
}
