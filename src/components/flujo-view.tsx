"use client";

import { ArrowDownLeft, ArrowUpRight, Scale } from "lucide-react";
import { PERIODS } from "@/lib/business";
import { describeDifference, formatRD } from "@/lib/money";
import { formatBusinessDate } from "@/lib/time";
import type { RangeReport } from "@/lib/types";
import { BusinessTabs } from "./business-tabs";
import { Legend } from "./charts";
import { PointsChart } from "./dashboard-charts";
import { PeriodSelect, reportPoints, usePeriodReport } from "./period-report";
import { useShift } from "./shift-context";
import { ShiftPanel } from "./shift-panel";
import { Alert, Card, CardTitle, cx, Empty, Kpi, PageAction } from "./ui";

export function FlujoView() {
  const { shift } = useShift();
  const { period, setPeriod, report, loading, error } = usePeriodReport("month", shift?.id);
  const t = report?.totals;
  // Dinero que entró de verdad: las ventas sin lo ya abonado, más los abonos del período (menos los devueltos).
  const deposits = t ? t.deposits_cash_cents + t.deposits_transfer_cents : 0;
  const received = t ? t.sales_cash_cents + t.sales_transfer_cents + deposits : 0;
  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <BusinessTabs income={t?.sales_total_cents ?? (loading || error ? null : 0)} expenses={t?.expenses_total_cents ?? (loading || error ? null : 0)} />
      <PageAction>
        <PeriodSelect value={period} onChange={setPeriod} />
      </PageAction>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 sm:gap-5 2xl:grid-cols-[24rem_minmax(0,1fr)]">
        <ShiftPanel />
        <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
          {error && <Alert tone="error">{error}</Alert>}
          {!report || !t ? (
            !error && (
              <Card>
                <Empty>{loading ? "Cargando…" : `No hay turnos en este período (${PERIODS.find((p) => p.value === period)!.label.toLowerCase()}).`}</Empty>
              </Card>
            )
          ) : (
            <div className={cx("flex flex-col gap-4 sm:gap-5", loading && "opacity-60")}>
              <div className="grid grid-cols-1 gap-4 sm:gap-5 md:grid-cols-3">
                <Kpi tone="income" icon={ArrowDownLeft} label="Entró" value={formatRD(received)} sub={deposits === 0 ? `Efectivo ${formatRD(t.sales_cash_cents)}` : `Ventas ${formatRD(received - deposits)} · Abonos ${formatRD(deposits)}`} />
                <Kpi tone="expense" icon={ArrowUpRight} label="Salió" value={formatRD(t.expenses_total_cents)} sub={`De caja ${formatRD(t.expenses_cash_cents)}`} />
                <Kpi icon={Scale} label="Flujo neto" value={formatRD(received - t.expenses_total_cents)} sub="Entró menos salió" />
              </div>
              <Card>
                <CardTitle action={<Legend items={[{ color: "var(--pos-brand)", label: "Ingresos" }, { color: "var(--pos-expense)", label: "Egresos" }]} />}>Ingresos y egresos</CardTitle>
                <div className="p-5">
                  <PointsChart points={reportPoints(report)} label="Ingresos y egresos del período" />
                </div>
              </Card>
              <CashByShift report={report} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Efectivo de cada turno, del más nuevo al más viejo. */
function CashByShift({ report }: { report: RangeReport }) {
  return (
    <Card className="min-w-0">
      <CardTitle>Efectivo por turno</CardTitle>
      <ul className="divide-y divide-pos-line">
        {[...report.shifts].reverse().map((s) => (
          <li key={s.id} className="grid grid-cols-2 gap-x-4 gap-y-2 px-5 py-4 text-sm md:grid-cols-[minmax(0,1.6fr)_repeat(5,minmax(0,1fr))] md:items-center">
            <div className="col-span-2 md:col-span-1">
              <p className="font-semibold">{formatBusinessDate(s.business_date)}</p>
              <p className="text-xs text-pos-slate">
                {s.opened_by} · {s.closing ? describeDifference(s.closing.difference_cents) : s.status === "open" ? "Turno abierto" : "Sin datos de cierre"}
              </p>
            </div>
            {[
              ["Fondo inicial", s.totals.opening_cash_cents],
              ["Ventas en efectivo", s.totals.sales_cash_cents],
              ["Abonos en efectivo", s.totals.deposits_cash_cents],
              ["Gastos de caja", -s.totals.expenses_cash_cents],
              ["Efectivo esperado", s.totals.expected_cash_cents],
            ].map(([label, cents], i) => (
              <div key={label} className="md:text-right">
                <p className="text-xs text-pos-slate">{label}</p>
                <p className={cx("whitespace-nowrap tabular-nums", i === 4 && "font-semibold")}>{formatRD(cents as number)}</p>
              </div>
            ))}
          </li>
        ))}
      </ul>
    </Card>
  );
}
