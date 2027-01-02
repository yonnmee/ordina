"use client";

import { BusinessTabs } from "./business-tabs";
import { Details } from "./home/details";
import { DgiiNotice, Hero } from "./home/hero";
import { LiveSection } from "./home/live";
import { usePeriodReport } from "./period-report";

export function DashboardView() {
  // El período se elige en "Más detalles"; los totales de arriba en el teléfono siguen ese mismo período.
  const periodReport = usePeriodReport();
  const { report, loading, error } = periodReport;
  // Sin turnos en el período el reporte llega vacío: eso es cero, no "sin dato".
  const known = !!report || (!loading && !error);
  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <BusinessTabs income={known ? (report?.totals.sales_total_cents ?? 0) : null} expenses={known ? (report?.totals.expenses_total_cents ?? 0) : null} />
      {/* El saludo va pegado a "Vendido hoy", lo primero que se ve; debajo, Cuentas por cobrar y Utilidades, y luego el aviso de la DGII. */}
      <div className="flex flex-col gap-2">
        <Hero />
        <LiveSection />
      </div>
      <DgiiNotice />
      <Details periodReport={periodReport} />
    </div>
  );
}
