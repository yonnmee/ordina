"use client";

import { Banknote, ChartColumn, ChartPie, ChevronRight, Landmark, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { accruedDaily, accruedHourly, periodRange } from "@/lib/business";
import { formatRD } from "@/lib/money";
import { businessDateToday } from "@/lib/time";
import type { DepositMovement, Order, RangeReport, Sale } from "@/lib/types";
import { useBanks } from "../banks";
import { AreaChart, dailyPoints, hourlyPoints, Legend, Ring } from "../charts";
import type { usePeriodReport } from "../period-report";
import { useShift } from "../shift-context";
import { Alert, Card, cx, IconTile, Segmented } from "../ui";
import { useApi } from "../use-api";

function Panel({ title, icon: Icon, action, link, className, children }: { title: string; icon: LucideIcon; action?: ReactNode; link?: { href: string; label: string }; className?: string; children: ReactNode }) {
  return (
    <Card className={cx("flex min-w-0 flex-col", className)}>
      <div className="mx-6 flex min-h-18 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-pos-line py-3">
        <h2 className="flex min-w-0 items-center gap-3 text-lg leading-snug font-semibold text-pos-ink">
          <IconTile icon={Icon} size="sm" />
          {title}
        </h2>
        {action}
      </div>
      <div className="flex flex-1 flex-col gap-4 p-6">{children}</div>
      {link && (
        <Link href={link.href} className="flex h-11 items-center justify-center gap-1 border-t border-pos-line text-sm font-semibold text-pos-link hover:text-pos-brand-ink">
          {link.label}
          <ChevronRight aria-hidden className="h-4 w-4" />
        </Link>
      )}
    </Card>
  );
}

function Nothing({ children }: { children: ReactNode }) {
  return <p className="m-auto py-10 text-center text-sm text-pos-slate">{children}</p>;
}

/** Gráficas y cuentas del mes. */
export function Details({ periodReport }: { periodReport: ReturnType<typeof usePeriodReport> }) {
  const { period, report, loading, error } = periodReport;
  const { data: ordersData, error: ordersError } = useApi<{ orders: Order[] }>("/api/orders");
  const orders = ordersData?.orders ?? null;

  const today = businessDateToday();
  const { from, to } = periodRange(period, today);
  // Sin turnos en el período el reporte llega vacío: eso es cero, no "sin dato".
  const known = !!report || (!loading && !error);

  return (
    <section aria-label="Gráficas del mes" className="@container flex flex-col gap-3 sm:gap-4">
      {error && <Alert tone="error">{error}</Alert>}
      {ordersError && <Alert tone="error">{ordersError}</Alert>}

      <IncomePanel report={report} orders={orders} from={from} to={to} loading={loading} known={known} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:gap-4 @xl:grid-cols-2">
        <Panel icon={ChartPie} title="Gastos por categoría" link={{ href: "/gastos", label: "Ver gastos" }}>
          {report ? <ExpenseRing report={report} /> : <Nothing>{loading ? "Cargando…" : error ? "No se pudo cargar." : "Sin gastos este mes."}</Nothing>}
        </Panel>
        <AccountsPanel />
      </div>
    </section>
  );
}

type Basis = "accrued" | "paid";

/** Causado: lo cobrado más lo que falta por cobrar de los pedidos. Pagado: solo ventas cobradas. */
function IncomePanel({ report, orders, from, to, loading, known }: { report: RangeReport | null; orders: Order[] | null; from: string; to: string; loading: boolean; known: boolean }) {
  const [basis, setBasis] = useState<Basis>("paid");
  const series = useMemo(() => {
    const extra = basis === "accrued" ? (orders ?? []) : [];
    return from === to ? hourlyPoints(accruedHourly(report?.hourly ?? [], extra, from)) : dailyPoints(from, to, accruedDaily(report?.daily ?? [], extra, from, to));
  }, [report, orders, basis, from, to]);
  return (
    <Panel
      icon={ChartColumn}
      title="Ingresos vs gastos"
      action={
        <Segmented
          label="Qué ingresos contar"
          size="sm"
          value={basis}
          onChange={setBasis}
          options={[
            { value: "accrued", label: "Causado" },
            { value: "paid", label: "Pagado" },
          ]}
        />
      }
    >
      <div className={cx("flex flex-col gap-3", loading && report && "opacity-60")}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="text-xs text-pos-slate">{basis === "paid" ? "Este mes · Solo ventas cobradas." : "Este mes · Ventas cobradas más pedidos por cobrar."}</p>
          <Legend items={[{ color: "var(--pos-brand)", label: "Ingresos" }, { color: "var(--pos-expense)", label: "Gastos" }]} />
        </div>
        <AreaChart series={series} label="Ingresos y gastos del período" empty={loading ? "Cargando…" : known ? "Sin movimientos en estas fechas" : "No se pudo cargar"} />
      </div>
    </Panel>
  );
}

function ExpenseRing({ report }: { report: RangeReport }) {
  // El reporte separa cada categoría por origen (caja o transferencia): aquí se suman.
  const byCategory = new Map<string, { label: string; value: number }>();
  for (const g of report.by_category) {
    const row = byCategory.get(g.category) ?? { label: g.category_name, value: 0 };
    row.value += g.total_cents;
    byCategory.set(g.category, row);
  }
  const items = [...byCategory.values()].sort((a, b) => b.value - a.value);
  return (
    <div className="flex flex-1 flex-col justify-center gap-4 *:w-full">
      <p className="text-xs text-pos-slate">Este mes</p>
      <Ring items={items} label="Gastos por categoría" empty="Sin gastos en estas fechas." center={String(items.length)} centerLabel={items.length === 1 ? "categoría" : "categorías"} format={formatRD} />
    </div>
  );
}

/** Caja: efectivo esperado del turno. Bancos: la app no conoce su saldo, solo lo recibido en el turno. */
function AccountsPanel() {
  const { shift, totals, loading } = useShift();
  const { banks, error: banksError } = useBanks();
  const { data, error } = useApi<{ sales: Sale[]; deposits: DepositMovement[] }>(shift && `/api/sales?shift_id=${shift.id}`);
  const sales = data?.sales.filter((s) => s.status === "paid" && s.transfer_cents > 0) ?? null;

  const deposits = data?.deposits.filter((d) => !d.voided && d.method !== "efectivo") ?? [];
  // De una venta de pedido solo cuenta el resto: su abono se sumó cuando se recibió.
  const received = (bank: string | null) =>
    (sales ?? []).filter((s) => s.transfer_bank === bank).reduce((sum, s) => sum + s.transfer_cents - s.prepaid_transfer_cents, 0) +
    deposits.filter((d) => d.transfer_bank === bank).reduce((sum, d) => sum + (d.kind === "refund" ? -d.amount_cents : d.amount_cents), 0);
  const noBank = received(null);
  const rows = [
    ...banks.filter((b) => b.is_active || received(b.id) !== 0).map((b) => ({ key: b.id, name: b.bank_name, cents: received(b.id) })),
    ...(noBank !== 0 ? [{ key: "sin-banco", name: "Sin banco anotado", cents: noBank }] : []),
  ];
  const failed = error ?? banksError;

  return (
    <Panel icon={Landmark} title="Cuentas y cajas" link={{ href: "/flujo-de-caja", label: shift ? "Ver turno" : "Abrir turno" }}>
      <ul className="-my-3 divide-y divide-pos-line">
        <AccountRow icon="cash" name="Caja" detail={shift ? "Efectivo esperado ahora" : loading ? "Cargando…" : "Sin turno abierto"} value={totals ? formatRD(totals.expected_cash_cents) : "—"} />
        {rows.map((r) => (
          <AccountRow key={r.key} icon="bank" name={r.name} detail={shift ? "Recibido en este turno" : "Sin turno abierto"} value={shift && sales ? formatRD(r.cents) : "—"} />
        ))}
      </ul>
      {failed && <Alert tone="error">{failed}</Alert>}
    </Panel>
  );
}

function AccountRow({ icon, name, detail, value }: { icon: "cash" | "bank"; name: string; detail: string; value: string }) {
  const Icon = icon === "cash" ? Banknote : Landmark;
  return (
    <li className="flex items-center gap-3 py-3">
      <span aria-hidden className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", icon === "cash" ? "bg-pos-ok-soft text-pos-ok-ink" : "bg-pos-brand-soft text-pos-link")}>
        <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{name}</span>
        <span className="block text-xs text-pos-slate">{detail}</span>
      </span>
      <span className="text-sm font-semibold whitespace-nowrap tabular-nums">{value}</span>
    </li>
  );
}
