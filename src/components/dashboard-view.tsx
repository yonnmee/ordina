"use client";

import { Banknote, ChevronRight, Landmark, Minus, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { accruedDaily, accruedHourly, customerTotals, orderBalance, orderDate, PERIODS, periodRange, receivablesByMonth, trendPercent } from "@/lib/business";
import { api } from "@/lib/client";
import { formatRD } from "@/lib/money";
import { businessDateToday } from "@/lib/time";
import type { Order, RangeReport, Sale } from "@/lib/types";
import { useBanks } from "./banks";
import { BusinessTabs } from "./business-tabs";
import { AreaChart, dailyPoints, hourlyPoints, Legend, Ring, TopProductsDonut } from "./charts";
import { AGES, ReceivablesChart } from "./dashboard-charts";
import { PeriodSelect, usePeriodReport, usePreviousTotals } from "./period-report";
import { GettingStarted } from "./getting-started";
import { useShift } from "./shift-context";
import { Alert, Amount, Card, cx, Segmented } from "./ui";

/** /api/orders devuelve los pedidos activos y los más recientes, hasta este número. */
const ORDERS_LIMIT = 300;

function Panel({ title, action, link, className, children }: { title: string; action?: ReactNode; link?: { href: string; label: string }; className?: string; children: ReactNode }) {
  return (
    <Card className={cx("flex min-w-0 flex-col", className)}>
      <div className="flex min-h-15 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-pos-line px-5 py-3">
        <h2 className="text-[15px] font-semibold text-pos-ink">{title}</h2>
        {action}
      </div>
      <div className="flex flex-1 flex-col gap-4 p-5">{children}</div>
      {link && (
        <Link href={link.href} className="flex h-11 items-center justify-center gap-1 border-t border-pos-line text-sm font-semibold text-pos-link hover:text-pos-brand-hover">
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

export function DashboardView() {
  const { period, setPeriod, report, loading, error } = usePeriodReport();
  const previous = usePreviousTotals(period);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  useEffect(() => {
    api<{ orders: Order[] }>("/api/orders")
      .then((d) => setOrders(d.orders))
      .catch((e) => setOrdersError((e as Error).message));
  }, []);

  const today = businessDateToday();
  const { from, to } = periodRange(period, today);
  const t = report?.totals;
  const sub = PERIODS.find((p) => p.value === period)!.label;
  // Sin turnos en el período el reporte llega vacío: eso es cero, no "sin dato".
  const known = !!report || (!loading && !error);
  const money = (cents: number | undefined) => (known ? formatRD(cents ?? 0) : "—");

  const unpaid = useMemo(() => orders?.filter((o) => orderBalance(o) > 0), [orders]);
  const customers = useMemo(() => orders && customerTotals(orders.filter((o) => orderDate(o) >= from && orderDate(o) <= to)), [orders, from, to]);
  // Si la lista llegó completa hasta su límite y no alcanza el inicio del período, faltan pedidos viejos.
  const partial = !!orders && orders.length >= ORDERS_LIMIT && orders.every((o) => orderDate(o) >= from || orderBalance(o) > 0);
  const pending = ordersError ? "Sin conexión" : "Ahora mismo";

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <GettingStarted />
      <BusinessTabs income={known ? (t?.sales_total_cents ?? 0) : null} expenses={known ? (t?.expenses_total_cents ?? 0) : null} />
      <div className="sm:w-52 lg:-mt-[50px] lg:self-end">
        <PeriodSelect value={period} onChange={setPeriod} />
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {ordersError && <Alert tone="error">{ordersError}</Alert>}

      {/* Una sola tarjeta: las líneas divisorias son el fondo que se ve entre las celdas. */}
      <Card className={cx("grid grid-cols-2 gap-px overflow-hidden bg-pos-line md:grid-cols-6 xl:grid-cols-5", loading && report && "opacity-60")}>
        <Metric href="/pedidos" label="Cuentas por cobrar" value={unpaid ? formatRD(unpaid.reduce((s, o) => s + orderBalance(o), 0)) : "—"} sub={pending} brand className="col-span-2 xl:col-span-1" />
        <Metric href="/transacciones" label="Ventas totales" value={money(t?.sales_total_cents)} sub={sub} trend={t && trendPercent(t.sales_total_cents, previous?.sales_total_cents)} brand className="col-span-2 xl:col-span-1" />
        <Metric href="/reporte" label="Utilidades" value={money(t?.net_balance_cents)} sub={sub} trend={t && trendPercent(t.net_balance_cents, previous?.net_balance_cents)} className="col-span-2 xl:order-1 xl:col-span-1" />
        <Metric href="/pedidos" label="Pedidos por cobrar" value={unpaid ? String(unpaid.length) : "—"} sub={pending} className="md:col-span-3 xl:col-span-1" />
        <Metric href="/pedidos" label="Clientes" value={customers ? `${customers.length}${partial ? "+" : ""}` : "—"} sub={`Con pedidos · ${sub}`} className="md:col-span-3 xl:order-2 xl:col-span-1" />
      </Card>

      <IncomePanel report={report} orders={orders} from={from} to={to} loading={loading} known={known} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5 md:grid-cols-2 xl:grid-cols-5">
        <Panel title="Cuentas por cobrar" link={{ href: "/pedidos", label: "Ver pedidos" }} className="xl:col-span-3">
          {!orders ? <Nothing>{ordersError ? "No se pudo cargar." : "Cargando…"}</Nothing> : unpaid!.length === 0 ? <Nothing>No hay pedidos por cobrar.</Nothing> : <Receivables orders={orders} today={today} />}
        </Panel>
        <SalesPanel report={report} customers={customers} known={known} partial={partial} failed={!!ordersError} />
        <Panel title="Gastos por categoría" link={{ href: "/gastos", label: "Ver gastos" }} className="xl:col-span-3">
          {report ? <ExpenseRing report={report} /> : <Nothing>{loading ? "Cargando…" : error ? "No se pudo cargar." : "Sin gastos en estas fechas."}</Nothing>}
        </Panel>
        <AccountsPanel />
      </div>
    </div>
  );
}

function Metric({ href, label, value, sub, trend, brand, className }: { href: string; label: string; value: string; sub: string; trend?: number | null; brand?: boolean; className?: string }) {
  const up = (trend ?? 0) > 0;
  const Icon = !trend ? Minus : up ? TrendingUp : TrendingDown;
  return (
    <Link href={href} className={cx("flex min-w-0 flex-col gap-1 bg-pos-card px-5 py-4 transition-colors -outline-offset-2 hover:bg-pos-soft xl:px-4 2xl:px-5", className)}>
      <span className="text-[13px] font-medium text-pos-slate">{label}</span>
      <span className={cx("text-[22px] leading-tight font-bold xl:text-[19px] 2xl:text-[22px]", brand ? "text-pos-brand" : "text-pos-ink")}>
        <Amount value={value} />
      </span>
      <span className="flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-pos-slate">
        {sub}
        {trend !== null && trend !== undefined && (
          <span title="Frente al período anterior" className={cx("flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-semibold", !trend ? "bg-pos-fill text-pos-slate" : up ? "bg-pos-ok-soft text-pos-ok-ink" : "bg-pos-rose-soft text-pos-rose-ink")}>
            <Icon aria-hidden className="h-3 w-3" strokeWidth={2.4} />
            <span className="tabular-nums">
              {!trend ? "" : up ? "+" : "−"}
              {Math.abs(trend)}%
            </span>
            <span className="sr-only">frente al período anterior</span>
          </span>
        )}
      </span>
    </Link>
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
          <p className="text-xs text-pos-slate">{basis === "paid" ? "Solo ventas cobradas." : "Ventas cobradas más pedidos por cobrar."}</p>
          <Legend items={[{ color: "var(--pos-brand)", label: "Ingresos" }, { color: "var(--pos-expense)", label: "Gastos" }]} />
        </div>
        <AreaChart series={series} label="Ingresos y gastos del período" empty={loading ? "Cargando…" : known ? "Sin movimientos en estas fechas" : "No se pudo cargar"} />
      </div>
    </Panel>
  );
}

function Receivables({ orders, today }: { orders: Order[]; today: string }) {
  const rows = receivablesByMonth(orders, today);
  return (
    <>
      <ReceivablesChart rows={rows} />
      <ul className="grid grid-cols-1 gap-x-4 gap-y-2 min-[480px]:grid-cols-3 md:grid-cols-1 xl:grid-cols-3">
        {AGES.map((a, k) => (
          <li key={a.label} className="flex items-baseline justify-between gap-2 text-xs text-pos-slate min-[480px]:block md:flex xl:block">
            <span className="flex items-center gap-1.5">
              <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: a.color }} />
              {a.label}
            </span>
            <span className="text-sm font-semibold whitespace-nowrap text-pos-ink tabular-nums">{formatRD(rows.reduce((s, r) => s + r.ages[k], 0))}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function SalesPanel({ report, customers, known, partial, failed }: { report: RangeReport | null; customers: ReturnType<typeof customerTotals> | null; known: boolean; partial: boolean; failed: boolean }) {
  const [by, setBy] = useState<"customers" | "products">("customers");
  return (
    <Panel title="Ventas" link={{ href: "/reporte", label: "Ver reporte completo" }} className="xl:col-span-2">
      <Segmented
        label="Ventas por"
        size="sm"
        value={by}
        onChange={setBy}
        options={[
          { value: "customers", label: "Mejores clientes" },
          { value: "products", label: "Más vendidos" },
        ]}
      />
      <div className="flex flex-1 items-center *:w-full">
        {by === "products" ? (
          known ? <TopProductsDonut products={report?.top_products ?? []} /> : <Nothing>Sin datos todavía.</Nothing>
        ) : customers ? (
          <Ring
            items={customers.map((c) => ({ label: c.name, value: c.total_cents }))}
            label="Mejores clientes"
            empty="Sin pedidos en estas fechas."
            center={String(customers.length)}
            centerLabel={customers.length === 1 ? "cliente" : "clientes"}
            format={formatRD}
          />
        ) : (
          <Nothing>{failed ? "No se pudo cargar." : "Cargando…"}</Nothing>
        )}
      </div>
      {by === "customers" && <p className="text-xs text-pos-slate">{partial ? "Según los 300 pedidos más recientes." : "Según los pedidos."} Las ventas de mostrador no guardan cliente.</p>}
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
    <div className="flex flex-1 items-center *:w-full">
      <Ring items={items} label="Gastos por categoría" empty="Sin gastos en estas fechas." center={String(items.length)} centerLabel={items.length === 1 ? "categoría" : "categorías"} format={formatRD} />
    </div>
  );
}

/** Caja: efectivo esperado del turno. Bancos: la app no conoce su saldo, solo lo recibido en el turno. */
function AccountsPanel() {
  const { shift, totals, loading } = useShift();
  const { banks, error: banksError } = useBanks();
  const [sales, setSales] = useState<Sale[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shiftId = shift?.id;
  useEffect(() => {
    setSales(null);
    setError(null);
    if (!shiftId) return;
    api<{ sales: Sale[] }>(`/api/sales?shift_id=${shiftId}`)
      .then((d) => setSales(d.sales.filter((s) => s.status === "paid" && s.transfer_cents > 0)))
      .catch((e) => setError((e as Error).message));
  }, [shiftId]);

  const received = (bank: string | null) => (sales ?? []).filter((s) => s.transfer_bank === bank).reduce((sum, s) => sum + s.transfer_cents, 0);
  const noBank = received(null);
  const rows = [
    ...banks.filter((b) => b.is_active || received(b.id) > 0).map((b) => ({ key: b.id, name: b.bank_name, cents: received(b.id) })),
    ...(noBank > 0 ? [{ key: "sin-banco", name: "Sin banco anotado", cents: noBank }] : []),
  ];
  const failed = error ?? banksError;

  return (
    <Panel title="Cuentas y cajas" link={{ href: "/ajustes", label: shift ? "Ver turno y cuentas" : "Abrir turno" }} className="xl:col-span-2">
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
      <span aria-hidden className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", icon === "cash" ? "bg-pos-ok-soft text-pos-ok-ink" : "bg-pos-brand-soft text-pos-brand-ink")}>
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
