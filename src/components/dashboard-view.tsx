"use client";

import { Banknote, ChevronRight, Landmark } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { isOverdue, orderBalance, PERIODS } from "@/lib/business";
import { api } from "@/lib/client";
import { formatRD } from "@/lib/money";
import type { Order, RangeReport, Sale } from "@/lib/types";
import { useBanks } from "./banks";
import { BusinessTabs } from "./business-tabs";
import { Ring } from "./charts";
import { Legend, PointsChart, SplitBar } from "./dashboard-charts";
import { PeriodSelect, reportPoints, usePeriodReport } from "./period-report";
import { useShift } from "./shift-context";
import { Alert, Amount, Card, cx } from "./ui";

const GREEN = "var(--pos-green)";
const BLUE = "var(--pos-blue)";
const GRAY = "var(--pos-edge)";
const ORANGE = "var(--pos-orange)";

function Panel({ title, value, sub, link, children }: { title: string; value?: string; sub?: string; link?: { href: string; label: string }; children: ReactNode }) {
  return (
    <Card className="flex min-w-0 flex-col p-5">
      <h2 className="text-xs font-semibold tracking-[0.08em] text-pos-slate uppercase">{title}</h2>
      {value !== undefined && (
        <p className="mt-2 text-[28px] leading-tight font-bold text-pos-ink">
          <Amount value={value} />
        </p>
      )}
      {sub && <p className="mt-0.5 text-[13px] text-pos-slate">{sub}</p>}
      <div className="mt-4 flex flex-1 flex-col gap-3">{children}</div>
      {link && (
        <Link href={link.href} className="-mx-5 mt-4 -mb-5 flex h-11 items-center justify-center gap-1 border-t border-pos-line text-sm font-semibold text-pos-green hover:text-pos-green-hover">
          {link.label}
          <ChevronRight aria-hidden className="h-4 w-4" />
        </Link>
      )}
    </Card>
  );
}

function Nothing({ children }: { children: ReactNode }) {
  return <p className="py-10 text-center text-sm text-pos-slate">{children}</p>;
}

export function DashboardView() {
  const { period, setPeriod, report, loading, error } = usePeriodReport();
  const t = report?.totals;
  const sub = PERIODS.find((p) => p.value === period)!.label;
  const points = useMemo(() => reportPoints(report), [report]);
  const moved = !!t && (t.sales_total_cents > 0 || t.expenses_total_cents > 0);
  const net = t?.net_balance_cents ?? 0;
  const nothing = loading ? "Cargando…" : error ? "No se pudo cargar." : "Sin movimientos en estas fechas.";
  const shown = (cents: number | undefined) => (report ? formatRD(cents ?? 0) : loading || error ? "—" : formatRD(0));

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <BusinessTabs income={report ? t!.sales_total_cents : loading || error ? null : 0} expenses={report ? t!.expenses_total_cents : loading || error ? null : 0} />
      <div className="sm:w-52">
        <PeriodSelect value={period} onChange={setPeriod} />
      </div>
      {error && <Alert tone="error">{error}</Alert>}

      <div className={cx("grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5 md:grid-cols-2 xl:grid-cols-3", loading && report && "opacity-60")}>
        <Panel title="Flujo de caja" value={shown(net)} sub={`Entró menos salió · ${sub}`} link={{ href: "/flujo-de-caja", label: "Ver flujo de caja" }}>
          {moved ? (
            <>
              <PointsChart kind="bars" points={points} label="Ingresos y egresos del período" />
              <Legend items={[{ color: GREEN, label: "Ingresos" }, { color: "var(--pos-chart-out)", label: "Egresos" }]} />
            </>
          ) : (
            <Nothing>{nothing}</Nothing>
          )}
        </Panel>

        <Panel title="Gastos" value={shown(t?.expenses_total_cents)} sub={sub} link={{ href: "/gastos", label: "Ver gastos" }}>
          {report ? <ExpenseRing report={report} /> : <Nothing>{nothing}</Nothing>}
        </Panel>

        <Panel title="Pérdidas y ganancias" value={shown(net)} sub={`${net < 0 ? "Pérdida" : "Utilidad"} neta · ${sub}`} link={{ href: "/reporte", label: "Ver reporte completo" }}>
          {moved ? <ProfitBars income={t.sales_total_cents} expenses={t.expenses_total_cents} /> : <Nothing>{nothing}</Nothing>}
        </Panel>

        <ReceivablesPanel report={report} sub={sub} />

        <Panel title="Ventas" value={shown(t?.sales_total_cents)} sub={`${t?.sales_count ?? 0} ${t?.sales_count === 1 ? "venta pagada" : "ventas pagadas"} · ${sub}`} link={{ href: "/transacciones", label: "Ver transacciones" }}>
          {t && t.sales_total_cents > 0 ? <PointsChart kind="line" points={points} label="Ventas del período" /> : <Nothing>{loading || error ? nothing : "Sin ventas en estas fechas."}</Nothing>}
        </Panel>

        <AccountsPanel />
      </div>
    </div>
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
    <div className="flex flex-1 items-center">
      <div className="w-full">
        <Ring items={items} label="Gastos por categoría" empty="Sin gastos en estas fechas." center={String(items.length)} centerLabel={items.length === 1 ? "categoría" : "categorías"} format={formatRD} />
      </div>
    </div>
  );
}

function ProfitBars({ income, expenses }: { income: number; expenses: number }) {
  const max = Math.max(income, expenses);
  return (
    <div className="flex flex-1 flex-col justify-center gap-5">
      {[
        { label: "Ingresos", value: income, color: GREEN },
        { label: "Gastos", value: expenses, color: BLUE },
      ].map((r) => (
        <div key={r.label}>
          <p className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
            <span className="text-pos-slate">{r.label}</span>
            <span className="font-semibold tabular-nums">{formatRD(r.value)}</span>
          </p>
          <SplitBar className="h-6" max={max} parts={[r]} />
        </div>
      ))}
    </div>
  );
}

/** Pedidos por cobrar (al momento) y cómo entró lo ya cobrado en el período. */
function ReceivablesPanel({ report, sub }: { report: RangeReport | null; sub: string }) {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ orders: Order[] }>("/api/orders")
      .then((d) => setOrders(d.orders))
      .catch((e) => setError((e as Error).message));
  }, []);
  const now = Date.now();
  const sum = (list: Order[]) => list.reduce((s, o) => s + orderBalance(o), 0);
  const overdue = sum((orders ?? []).filter((o) => isOverdue(o, now)));
  const upcoming = sum(orders ?? []) - overdue;
  const cash = report?.totals.sales_cash_cents ?? 0;
  const transfer = report?.totals.sales_transfer_cents ?? 0;

  return (
    <Panel title="Facturas y cobros" value={orders ? formatRD(overdue + upcoming) : "—"} sub="Pedidos por cobrar ahora" link={{ href: "/pedidos", label: "Ver pedidos" }}>
      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : (
        <div className="flex flex-1 flex-col justify-center gap-5">
          <PairBar left={{ label: "Vencido", value: overdue, color: ORANGE }} right={{ label: "Por vencer", value: upcoming, color: GRAY }} />
          <div>
            <p className="mb-2 text-xs text-pos-slate">Cobrado · {sub}</p>
            <PairBar left={{ label: "En efectivo", value: cash, color: GREEN }} right={{ label: "Depositado", value: transfer, color: "var(--pos-green-light)" }} />
          </div>
        </div>
      )}
    </Panel>
  );
}

type Part = { label: string; value: number; color: string };
function PairBar({ left, right }: { left: Part; right: Part }) {
  return (
    <div>
      <div className="mb-2 flex justify-between gap-3">
        {[left, right].map((p, i) => (
          <div key={p.label} className={i ? "text-right" : ""}>
            <p className="text-[15px] font-semibold whitespace-nowrap tabular-nums">{formatRD(p.value)}</p>
            <p className={cx("flex items-center gap-1.5 text-xs text-pos-slate", i === 1 && "justify-end")}>
              <span aria-hidden className="h-2.5 w-2.5 rounded-[2px]" style={{ background: p.color }} />
              {p.label}
            </p>
          </div>
        ))}
      </div>
      <SplitBar parts={[left, right]} />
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
    <Panel title="Cuentas y cajas" link={{ href: "/ajustes", label: shift ? "Ver turno y cuentas" : "Abrir turno" }}>
      <ul className="-my-1 divide-y divide-pos-line">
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
      <span aria-hidden className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white", icon === "cash" ? "bg-pos-green" : "bg-pos-blue-link")}>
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
