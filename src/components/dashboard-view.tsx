"use client";

import { Banknote, ChartColumn, ChartPie, ChevronRight, CircleDollarSign, HandCoins, Landmark, Minus, Plus, ReceiptText, ShoppingBag, TrendingUp, Users, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { accruedDaily, accruedHourly, customerTotals, orderBalance, orderDate, PERIODS, periodRange, receivablesByMonth, trendPercent, withSalesCustomers } from "@/lib/business";
import { formatRD } from "@/lib/money";
import { businessDateToday } from "@/lib/time";
import type { DepositMovement, Order, RangeReport, Sale } from "@/lib/types";
import { useBanks } from "./banks";
import { useBusiness } from "./business-context";
import { BusinessTabs } from "./business-tabs";
import { AreaChart, dailyPoints, hourlyPoints, Legend, Ring, TopProductsDonut } from "./charts";
import { AGES, ReceivablesChart } from "./dashboard-charts";
import { PeriodSelect, usePeriodReport, usePreviousReport } from "./period-report";
import { GettingStarted } from "./getting-started";
import { useShift } from "./shift-context";
import { Alert, Card, cx, IconTile, Kpi, PageAction, Segmented } from "./ui";
import { useApi } from "./use-api";

/** /api/orders devuelve los pedidos activos y los más recientes, hasta este número. */
const ORDERS_LIMIT = 300;

const QUICK_ACTION = "inline-flex h-12 items-center justify-center gap-2 rounded-xl text-base font-semibold text-white shadow-card transition-opacity hover:opacity-90 sm:w-40";

function Panel({ title, icon: Icon, action, link, className, children }: { title: string; icon: LucideIcon; action?: ReactNode; link?: { href: string; label: string }; className?: string; children: ReactNode }) {
  return (
    <Card className={cx("flex min-w-0 flex-col", className)}>
      <div className="mx-5 flex min-h-18 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-pos-line py-3">
        <h2 className="flex min-w-0 items-center gap-3 text-lg leading-snug font-semibold text-pos-ink">
          <IconTile icon={Icon} size="sm" />
          {title}
        </h2>
        {action}
      </div>
      <div className="flex flex-1 flex-col gap-4 p-5">{children}</div>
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

export function DashboardView() {
  const { period, setPeriod, report, loading, error } = usePeriodReport();
  const previousReport = usePreviousReport(period);
  const previous = previousReport?.totals;
  const { data: ordersData, error: ordersError } = useApi<{ orders: Order[] }>("/api/orders");
  const orders = ordersData?.orders ?? null;

  const today = businessDateToday();
  const { from, to } = periodRange(period, today);
  const t = report?.totals;
  const sub = PERIODS.find((p) => p.value === period)!.label;
  // Sin turnos en el período el reporte llega vacío: eso es cero, no "sin dato".
  const known = !!report || (!loading && !error);
  const money = (cents: number | undefined) => (known ? formatRD(cents ?? 0) : "—");

  const { productCosts } = useBusiness();
  // Sin costo por producto (AJUSTES), las utilidades son ventas menos gastos. Con él, utilidades solo cuando se sabe lo que costó todo lo vendido; mientras tanto es el balance (ventas menos gastos).
  const profit = report?.profit?.complete ? report.profit : null;
  const uncosted = report?.profit?.missing_products.length ?? 0;
  const previousProfit = previousReport?.profit?.complete ? previousReport.profit : null;

  const unpaid = useMemo(() => orders?.filter((o) => orderBalance(o) > 0), [orders]);
  // Clientes de los pedidos más los de las ventas de mostrador (que exigen el nombre).
  const customers = useMemo(
    () => orders && withSalesCustomers(customerTotals(orders.filter((o) => orderDate(o) >= from && orderDate(o) <= to)), report?.top_customers ?? []),
    [orders, from, to, report],
  );
  // Si la lista llegó completa hasta su límite y no alcanza el inicio del período, faltan pedidos viejos.
  const partial = !!orders && orders.length >= ORDERS_LIMIT && orders.every((o) => orderDate(o) >= from || orderBalance(o) > 0);
  const pending = ordersError ? "Sin conexión" : "Ahora mismo";

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <BusinessTabs income={known ? (t?.sales_total_cents ?? 0) : null} expenses={known ? (t?.expenses_total_cents ?? 0) : null} />
      <PageAction>
        <PeriodSelect value={period} onChange={setPeriod} />
      </PageAction>
      <div className="grid grid-cols-2 gap-3 sm:flex">
        <Link href="/venta" prefetch className={cx(QUICK_ACTION, "bg-pos-ok-solid")}>
          <Plus aria-hidden className="h-5 w-5" strokeWidth={2.4} /> Venta
        </Link>
        <Link href="/gastos" prefetch className={cx(QUICK_ACTION, "bg-pos-rose")}>
          <Minus aria-hidden className="h-5 w-5" strokeWidth={2.4} /> Gasto
        </Link>
      </div>
      <GettingStarted />
      {error && <Alert tone="error">{error}</Alert>}
      {ordersError && <Alert tone="error">{ordersError}</Alert>}

      <div className={cx("grid grid-cols-1 gap-3 md:grid-cols-6", loading && report && "opacity-60")}>
        <div className="md:col-span-2">
          <Kpi href="/pedidos" icon={Wallet} label="Cuentas por cobrar" value={unpaid ? formatRD(unpaid.reduce((s, o) => s + orderBalance(o), 0)) : "—"} sub={pending} accent />
        </div>
        <div className="md:col-span-2">
          <Kpi href="/transacciones" icon={TrendingUp} label="Ventas totales" value={money(t?.sales_total_cents)} sub={sub} trend={t && trendPercent(t.sales_total_cents, previous?.sales_total_cents)} />
        </div>
        <div className="md:col-span-2">
          {profit ? (
            <Kpi
              href="/reporte"
              icon={CircleDollarSign}
              label="Utilidades"
              value={formatRD(profit.profit_cents)}
              sub={profit.free_sales_cents > 0 ? `${sub} · ${formatRD(profit.free_sales_cents)} vendidos sin costo` : sub}
              trend={trendPercent(profit.profit_cents, previousProfit?.profit_cents)}
            />
          ) : (
            <Kpi
              href={uncosted > 0 ? "/catalogo" : "/reporte"}
              icon={CircleDollarSign}
              label={productCosts ? "Balance" : "Utilidades"}
              value={money(t?.net_balance_cents)}
              sub={uncosted > 0 ? `Falta el costo de ${uncosted} ${uncosted === 1 ? "producto" : "productos"}` : productCosts ? sub : `Ventas menos gastos · ${sub}`}
              trend={t && trendPercent(t.net_balance_cents, previous?.net_balance_cents)}
            />
          )}
        </div>
        <div className="md:col-span-3">
          <Kpi href="/pedidos" icon={ReceiptText} label="Pedidos por cobrar" value={unpaid ? String(unpaid.length) : "—"} sub={pending} />
        </div>
        <div className="md:col-span-3">
          <Kpi href="/pedidos" icon={Users} label="Clientes" value={customers ? `${customers.length}${partial ? "+" : ""}` : "—"} sub={`Pedidos y mostrador · ${sub}`} />
        </div>
      </div>

      <IncomePanel report={report} orders={orders} from={from} to={to} loading={loading} known={known} />

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5 md:grid-cols-2 xl:grid-cols-5">
        <Panel icon={HandCoins} title="Cuentas por cobrar" link={{ href: "/pedidos", label: "Ver pedidos" }} className="xl:col-span-3">
          {!orders ? <Nothing>{ordersError ? "No se pudo cargar." : "Cargando…"}</Nothing> : unpaid!.length === 0 ? <Nothing>No hay pedidos por cobrar.</Nothing> : <Receivables orders={orders} today={today} />}
        </Panel>
        <SalesPanel report={report} customers={customers} known={known} partial={partial} failed={!!ordersError} />
        <Panel icon={ChartPie} title="Gastos por categoría" link={{ href: "/gastos", label: "Ver gastos" }} className="xl:col-span-3">
          {report ? <ExpenseRing report={report} /> : <Nothing>{loading ? "Cargando…" : error ? "No se pudo cargar." : "Sin gastos en estas fechas."}</Nothing>}
        </Panel>
        <AccountsPanel />
      </div>
    </div>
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
    <Panel icon={ShoppingBag} title="Ventas" link={{ href: "/reporte", label: "Ver reporte completo" }} className="xl:col-span-2">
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
            empty="Sin clientes en estas fechas."
            center={String(customers.length)}
            centerLabel={customers.length === 1 ? "cliente" : "clientes"}
            format={formatRD}
          />
        ) : (
          <Nothing>{failed ? "No se pudo cargar." : "Cargando…"}</Nothing>
        )}
      </div>
      {by === "customers" && <p className="text-xs text-pos-slate">{partial ? "Según los 300 pedidos más recientes y las ventas de mostrador." : "Según los pedidos y las ventas de mostrador."}</p>}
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
    <Panel icon={Landmark} title="Cuentas y cajas" link={{ href: "/flujo-de-caja", label: shift ? "Ver turno" : "Abrir turno" }} className="xl:col-span-2">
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
