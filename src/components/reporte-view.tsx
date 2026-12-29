"use client";

import { ArrowLeftRight, Banknote, CircleDollarSign, Download, Lock, Printer, Scale, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { useState, type Ref } from "react";
import { api } from "@/lib/client";
import { depositRows } from "@/lib/deposit-rows";
import { CHANNEL_LABEL, PAYMENT_SOURCE_LABEL, type Channel } from "@/lib/labels";
import { describeDifference, formatRD, parseRdToCents } from "@/lib/money";
import { parsePersonName, withoutDigits } from "@/lib/person-name";
import { businessDateToday, dateRangeError, formatBusinessDate, formatDateRange, formatDateTime } from "@/lib/time";
import type { ProfitSummary, RangeReport, Report, Shift, ShiftReport } from "@/lib/types";
import { useBusiness } from "./business-context";
import { ChannelBars, IncomeExpenseChart, TopProductsDonut } from "./charts";
import { useShift } from "./shift-context";
import { useTurnoRequest } from "./url-request";
import { Alert, Button, Card, CardTitle, cx, Empty, Field, Input, inputClass, Kpi, MoneyInput, Segmented, Textarea, useToast } from "./ui";
import { useApi } from "./use-api";

type ChannelFilter = "all" | Exclude<Channel, "whatsapp">;
type Mode = "shift" | "range";

const NO_SHIFTS: Shift[] = [];

export function ReporteView() {
  const { refresh: refreshShift, shift: openShift, loading: shiftLoading } = useShift();
  const { business, receiptFooter } = useBusiness();
  const toast = useToast();
  const { data: shiftsData, reload: loadShifts } = useApi<{ shifts: Shift[] }>("/api/shifts", { reloadKey: openShift?.id });
  const shifts = shiftsData?.shifts ?? NO_SHIFTS;
  const [shiftId, setShiftId] = useState<string>("");
  const [mode, setMode] = useState<Mode>("shift");
  // Rango inicial: del primer día del mes a hoy.
  const [from, setFrom] = useState(() => `${businessDateToday().slice(0, 8)}01`);
  const [to, setTo] = useState(() => businessDateToday());
  const [channel, setChannel] = useState<ChannelFilter>("all");
  const rangeError = mode === "range" ? dateRangeError(from, to) : null;

  const query = new URLSearchParams();
  if (mode === "range") {
    query.set("from", from);
    query.set("to", to);
  } else if (shiftId) query.set("shift_id", shiftId);
  if (channel !== "all") query.set("channel", channel);
  const qs = query.toString();

  // Mientras se actualiza, lo que se ve puede ser viejo: se atenúa y no se puede imprimir ni cerrar el turno con eso.
  const {
    data,
    error,
    refreshing: loading,
    reload: loadReport,
  } = useApi<{ report: Report | null }>(rangeError ? null : `/api/reports${qs ? `?${qs}` : ""}`, { keepPrevious: true });
  const report = error ? null : (data?.report ?? null);

  const t = report?.totals;
  const f = report?.filtered_sales;

  // "Cerrar turno" desde la barra: se muestra el turno abierto y solo se enfoca su formulario, no el de otro reporte.
  const closeForm = useTurnoRequest("cerrar", !shiftLoading && !loading, () => {
    setMode("shift");
    setShiftId("");
  });

  return (
    <div className="flex flex-col gap-4">
      {/* Barra de herramientas */}
      <Card className="no-print flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="sm:w-64">
            <Segmented<Mode>
              label="Ver por turno o por rango de fechas"
              value={mode}
              onChange={setMode}
              options={[
                { value: "shift", label: "Un turno" },
                { value: "range", label: "Rango de fechas" },
              ]}
            />
          </div>
          {mode === "shift" ? (
            <select
              aria-label="Turno a revisar"
              value={shiftId}
              onChange={(e) => setShiftId(e.target.value)}
              className={cx(inputClass, "select-field sm:w-72")}
            >
              <option value="">Turno de hoy</option>
              {shifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {formatBusinessDate(s.business_date)} · {s.opened_by} · {s.status === "open" ? "Abierto" : "Cerrado"}
                </option>
              ))}
            </select>
          ) : (
            <div className="flex flex-col gap-2 sm:flex-row sm:gap-3">
              <label className="flex items-center gap-2 text-sm font-medium text-pos-slate">
                <span className="w-12 sm:w-auto">Desde</span>
                <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={cx(inputClass, "min-w-0 flex-1 sm:w-40")} />
              </label>
              <label className="flex items-center gap-2 text-sm font-medium text-pos-slate">
                <span className="w-12 sm:w-auto">Hasta</span>
                <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={cx(inputClass, "min-w-0 flex-1 sm:w-40")} />
              </label>
            </div>
          )}
          <div className="sm:w-72">
            <Segmented<ChannelFilter>
              label="Filtrar por canal"
              value={channel}
              onChange={setChannel}
              options={[
                { value: "all", label: "Todos" },
                { value: "counter", label: "Mostrador" },
                { value: "app", label: "App" },
              ]}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/reports/csv${qs ? `?${qs}` : ""}`}
            className={cx(
              "inline-flex h-11 items-center gap-1.5 rounded-xl border border-pos-edge bg-pos-card px-4 text-sm font-medium transition-colors hover:border-pos-brand",
              !report && "pointer-events-none opacity-50",
            )}
          >
            <Download aria-hidden className="h-4 w-4" /> Exportar CSV
          </a>
          <Button variant="soft" onClick={() => window.print()} disabled={!report || loading}>
            <Printer aria-hidden /> Imprimir cierre
          </Button>
        </div>
      </Card>

      {(rangeError ?? error) && <Alert tone="error">{rangeError ?? error}</Alert>}
      {!loading && !report && !error && !rangeError && (
        <Card>
          <Empty>{mode === "range" ? "No hay turnos en esas fechas. Prueba con otro rango." : "Todavía no hay turnos. Abre el primero en Flujo de caja."}</Empty>
        </Card>
      )}

      {report && t && f && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">
              <span className="print-only text-sm font-normal text-pos-slate">
                ORDINA · {business.name}
                {business.phone ? ` · ${business.phone}` : ""}
              </span>
              {report.kind === "shift"
                ? `Cierre del ${formatBusinessDate(report.shift.business_date)}`
                : `Cierres del ${formatDateRange(report.from, report.to)}`}
            </h2>
            <p className="text-sm text-pos-slate">
              {report.kind === "shift" ? (
                <>
                  Abrió {report.shift.opened_by} · {formatDateTime(report.shift.opened_at)} ·{" "}
                  <span className="font-semibold text-pos-ink">{report.shift.status === "open" ? "Turno abierto" : "Turno cerrado"}</span>
                </>
              ) : (
                <>
                  <span className="font-semibold text-pos-ink">
                    {report.shifts.length} {report.shifts.length === 1 ? "turno" : "turnos"}
                  </span>
                  {report.shifts.some((s) => s.status === "open") && " · Incluye el turno abierto"}
                </>
              )}
              {report.channel && <> · Canal: {CHANNEL_LABEL[report.channel]}</>}
            </p>
          </div>
          {receiptFooter && <p className="print-only text-xs text-pos-slate">{receiptFooter}</p>}

          <div className={cx("grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4", loading && "opacity-60")}>
            <div className={cx("sm:col-span-2", !report.profit?.complete && "xl:col-span-4")}>
              <Kpi
                icon={Scale}
                label={report.kind === "shift" ? "Balance neto del día" : "Balance neto del rango"}
                value={formatRD(t.net_balance_cents)}
                sub={`Ventas pagadas menos gastos${report.channel ? " · todos los canales" : ""}`}
                accent
              />
            </div>
            {report.profit?.complete && (
              <div className="sm:col-span-2">
                <Kpi icon={CircleDollarSign} label="Utilidades" value={formatRD(report.profit.profit_cents)} sub={`Ventas menos costo y gastos${report.channel ? " · todos los canales" : ""}`} />
              </div>
            )}
            <Kpi tone="income" icon={TrendingUp} label="Ventas totales" value={formatRD(f.total_cents)} sub={`${f.count} ${f.count === 1 ? "venta pagada" : "ventas pagadas"}`} />
            <Kpi tone="expense" icon={TrendingDown} label="Gastos totales" value={formatRD(t.expenses_total_cents)} sub={`Caja ${formatRD(t.expenses_cash_cents)}`} />
            {report.kind === "shift" ? (
              <Kpi
                icon={Wallet}
                label="Efectivo esperado en caja"
                value={formatRD(report.totals.expected_cash_cents)}
                sub={report.channel ? "Todo el turno (sin filtro de canal)" : `Fondo inicial ${formatRD(report.totals.opening_cash_cents)}`}
              />
            ) : (
              <Kpi icon={Banknote} label="Ventas en efectivo" value={formatRD(f.cash_cents)} />
            )}
            <Kpi icon={ArrowLeftRight} label="Ventas por transferencia" value={formatRD(f.transfer_cents)} />
          </div>

          <Card className="print-card">
            <CardTitle>Ingresos vs gastos</CardTitle>
            <div className="p-5">
              <IncomeExpenseChart report={report} />
            </div>
          </Card>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
            <Card className="print-card">
              <CardTitle>Ventas por canal</CardTitle>
              <div className="p-5">
                <ChannelBars byChannel={report.by_channel} channel={report.channel} />
              </div>
            </Card>
            <Card className="print-card">
              <CardTitle>Productos más vendidos</CardTitle>
              <div className="p-5">
                <TopProductsDonut products={report.top_products} />
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
            <Card className="print-card">
              <CardTitle>{report.kind === "shift" ? "Cuadre general" : "Resumen del rango"}</CardTitle>
              <dl className="divide-y divide-pos-line text-sm">
                {[
                  ...(report.kind === "shift" ? [["Fondo inicial", report.totals.opening_cash_cents]] : []),
                  ["Ventas en efectivo", t.sales_cash_cents],
                  ["Ventas por transferencia", t.sales_transfer_cents],
                  ...(t.sales_prepaid_cents > 0 ? [["Ventas pagadas antes con abono", t.sales_prepaid_cents]] : []),
                  ...depositRows(t),
                  ["Gastos de caja", -t.expenses_cash_cents],
                  ["Gastos por transferencia", -t.expenses_transfer_cents],
                ].map(([label, value]) => (
                  <div key={label as string} className="flex justify-between px-5 py-2.5">
                    <dt className="text-pos-slate">{label}</dt>
                    <dd className="tabular-nums">{formatRD(value as number)}</dd>
                  </div>
                ))}
                {report.kind === "shift" && (
                  <div className="flex justify-between px-5 py-2.5 font-semibold">
                    <dt>Efectivo esperado en caja</dt>
                    <dd className="tabular-nums">{formatRD(report.totals.expected_cash_cents)}</dd>
                  </div>
                )}
                <div className="flex justify-between px-5 py-2.5 font-semibold">
                  <dt>{report.kind === "shift" ? "Balance neto del día" : "Balance neto del rango"}</dt>
                  <dd className="tabular-nums">{formatRD(t.net_balance_cents)}</dd>
                </div>
              </dl>
              {report.profit && <ProfitDetail report={report} profit={report.profit} />}
              {report.by_category.length > 0 && (
                <div className="border-t border-pos-line px-5 py-4">
                  <p className="mb-2 text-sm font-semibold text-pos-ink">Gastos por categoría</p>
                  <ul className="flex flex-col gap-1.5 text-sm">
                    {report.by_category.map((g) => (
                      <li key={`${g.category}-${g.payment_source}`} className="flex justify-between gap-2">
                        <span>
                          {g.category_name} <span className="text-pos-slate">· {PAYMENT_SOURCE_LABEL[g.payment_source]} · {g.count}</span>
                        </span>
                        <span className="tabular-nums">{formatRD(g.total_cents)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>

            {report.kind === "range" ? (
              <RangeShifts report={report} />
            ) : report.shift.status === "open" ? (
              <CloseShiftForm
                key={report.shift.id}
                formRef={report.shift.id === openShift?.id ? closeForm : undefined}
                report={report}
                updating={loading}
                onClosed={async () => {
                  toast.show("Turno cerrado");
                  await Promise.all([refreshShift(), loadShifts(), loadReport()]);
                }}
              />
            ) : (
              <SavedClosing report={report} />
            )}
          </div>
        </>
      )}
      {toast.node}
    </div>
  );
}

/** De las ventas a las utilidades; si falta el costo de algo vendido, dice de qué productos. */
function ProfitDetail({ report, profit }: { report: Report; profit: ProfitSummary }) {
  if (!profit.complete) {
    const names = profit.missing_products;
    if (names.length === 0) return null;
    return (
      <p className="border-t border-pos-line px-5 py-4 text-sm text-pos-slate">
        Para ver las utilidades falta el costo de {names.slice(0, 5).join(", ")}
        {names.length > 5 ? ` y ${names.length - 5} más` : ""}. Agrégalo en Catálogo.
      </p>
    );
  }
  const rows: [string, number][] = [
    ["Ventas totales", report.totals.sales_total_cents],
    ["Costo de lo vendido", -profit.cost_cents],
    ["Gastos, sin compras de insumos", -(report.totals.expenses_total_cents - profit.supply_expenses_cents)],
  ];
  return (
    <div className="border-t border-pos-line px-5 py-4 text-sm">
      <p className="mb-2 font-semibold text-pos-ink">Utilidades</p>
      <dl className="flex flex-col gap-1.5">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-pos-slate">{label}</dt>
            <dd className="tabular-nums">{formatRD(value)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-2 font-semibold">
          <dt>Utilidades</dt>
          <dd className="tabular-nums">{formatRD(profit.profit_cents)}</dd>
        </div>
      </dl>
      {profit.free_sales_cents > 0 && <p className="mt-2 text-xs text-pos-slate">Incluye {formatRD(profit.free_sales_cents)} de productos libres, que no tienen costo anotado.</p>}
    </div>
  );
}

/** Cuadre de caja de cada turno del rango. */
function RangeShifts({ report }: { report: RangeReport }) {
  return (
    <Card className="print-card">
      <CardTitle>Turnos del rango</CardTitle>
      <ul className="divide-y divide-pos-line text-sm">
        {report.shifts.map((s) => (
          <li key={s.id} className="flex flex-col gap-1 px-5 py-3">
            <div className="flex justify-between gap-3">
              <span className="font-semibold">
                {formatBusinessDate(s.business_date)} <span className="font-normal text-pos-slate">· {s.opened_by}</span>
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{formatRD(s.totals.sales_total_cents)}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-x-3 text-xs text-pos-slate tabular-nums">
              <span>Gastos {formatRD(s.totals.expenses_total_cents)}</span>
              <span>{s.closing ? `Caja: ${describeDifference(s.closing.difference_cents)}` : s.status === "open" ? "Turno abierto" : "Sin datos de cierre"}</span>
            </div>
          </li>
        ))}
      </ul>
      {report.channel && <p className="border-t border-pos-line px-5 py-3 text-xs text-pos-slate">Ventas de todos los canales (sin filtro).</p>}
    </Card>
  );
}

const LETTERS_ONLY = "En “Cierra” escribe un nombre: solo letras, sin números.";

function CloseShiftForm({
  report,
  updating,
  onClosed,
  formRef,
}: {
  report: ShiftReport;
  updating: boolean;
  onClosed: () => Promise<void>;
  formRef?: Ref<HTMLFormElement>;
}) {
  const [closedBy, setClosedBy] = useState("");
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const countedCents = parseRdToCents(counted);
  const expected = report.totals.expected_cash_cents;

  return (
    <Card className="no-print">
      <CardTitle>Confirmar cierre del día</CardTitle>
      <form
        ref={formRef}
        className="flex scroll-mt-44 flex-col gap-4 p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          const closerName = parsePersonName(closedBy);
          if (!closedBy.trim()) return setError("Escribe quién cierra.");
          if (!closerName) return setError(LETTERS_ONLY);
          if (countedCents === null) return setError("Escribe el efectivo contado (máximo 2 decimales).");
          setBusy(true);
          try {
            await api(`/api/shifts/${report.shift.id}/close`, {
              body: { closed_by: closerName, counted_cash_cents: countedCents, closing_note: note.trim() || null },
            });
            await onClosed();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Cierra">
          {(id) => (
            <Input
              id={id}
              value={closedBy}
              onChange={(e) => {
                const clean = withoutDigits(e.target.value);
                setClosedBy(clean);
                setError(clean === e.target.value ? null : LETTERS_ONLY);
              }}
              maxLength={100}
            />
          )}
        </Field>
        <Field label="Efectivo real contado">{(id) => <MoneyInput id={id} value={counted} onChange={(e) => setCounted(e.target.value)} />}</Field>
        <div className="grid grid-cols-2 gap-3 rounded-2xl bg-pos-soft p-4 text-sm">
          <div>
            <p className="text-xs text-pos-slate">Esperado en caja</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums">{formatRD(expected)}</p>
          </div>
          <div>
            <p className="text-xs text-pos-slate">Diferencia</p>
            <p className="mt-0.5 text-lg font-bold tabular-nums" aria-live="polite">
              {countedCents === null ? "—" : describeDifference(countedCents - expected)}
            </p>
          </div>
        </div>
        <Field label="Nota de cierre (opcional)">{(id) => <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />}</Field>
        {error && <Alert tone="error">{error}</Alert>}
        <p className="text-xs text-pos-slate">Al cerrar, el turno ya no acepta ventas, gastos ni anulaciones.</p>
        <Button type="submit" variant="primary" size="lg" disabled={busy || updating} className="w-full">
          <Lock aria-hidden /> {busy ? "Cerrando…" : "Confirmar cierre"}
        </Button>
      </form>
    </Card>
  );
}

function SavedClosing({ report }: { report: ShiftReport }) {
  const c = report.closing;
  if (!c) {
    return (
      <Card className="print-card">
        <CardTitle>Cierre guardado</CardTitle>
        <Empty>Este turno está cerrado pero no tiene datos de cierre.</Empty>
      </Card>
    );
  }
  const rows: [string, string][] = [
    ["Cerró", c.closed_by],
    ["Fecha y hora", formatDateTime(c.closed_at)],
    ["Ventas en efectivo", formatRD(c.sales_cash_cents)],
    ["Ventas por transferencia", formatRD(c.sales_transfer_cents)],
    ...depositRows(c).map(([label, cents]): [string, string] => [label, formatRD(cents)]),
    ["Gastos de caja", formatRD(c.expenses_cash_cents)],
    ["Gastos por transferencia", formatRD(c.expenses_transfer_cents)],
    ["Efectivo esperado", formatRD(c.expected_cash_cents)],
    ["Efectivo contado", formatRD(c.counted_cash_cents)],
  ];
  return (
    <Card className="print-card">
      <CardTitle>Cierre guardado</CardTitle>
      <dl className="divide-y divide-pos-line text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 px-5 py-2.5">
            <dt className="text-pos-slate">{k}</dt>
            <dd className="text-right tabular-nums">{v}</dd>
          </div>
        ))}
        <div className="flex justify-between px-5 py-3 text-base font-semibold">
          <dt>Cuadre</dt>
          <dd className="tabular-nums">{describeDifference(c.difference_cents)}</dd>
        </div>
      </dl>
      {c.closing_note && <p className="border-t border-pos-line px-5 py-3 text-sm text-pos-slate">Nota: {c.closing_note}</p>}
    </Card>
  );
}
