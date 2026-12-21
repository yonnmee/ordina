"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { CHANNEL_LABEL, PAYMENT_SOURCE_LABEL, type Channel } from "@/lib/labels";
import { describeDifference, formatRD, parseRdToCents } from "@/lib/money";
import { reportToWhatsApp } from "@/lib/report-text";
import { formatBusinessDate, formatDateTime } from "@/lib/time";
import type { Report, Shift } from "@/lib/types";
import { ChannelBars, IncomeExpenseChart, TopProductsDonut } from "./charts";
import { useShift } from "./shift-context";
import { Alert, Button, Card, CardTitle, cx, Empty, Field, Input, inputClass, Kpi, MoneyInput, Segmented, Textarea, useToast } from "./ui";

type ChannelFilter = "all" | Channel;

export function ReporteView() {
  const { refresh: refreshShift, shift: openShift } = useShift();
  const toast = useToast();
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [shiftId, setShiftId] = useState<string>("");
  const [channel, setChannel] = useState<ChannelFilter>("all");
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const query = new URLSearchParams();
  if (shiftId) query.set("shift_id", shiftId);
  if (channel !== "all") query.set("channel", channel);
  const qs = query.toString();

  const loadShifts = useCallback(async () => {
    const d = await api<{ shifts: Shift[] }>("/api/shifts");
    setShifts(d.shifts);
  }, []);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api<{ report: Report | null }>(`/api/reports${qs ? `?${qs}` : ""}`);
      setReport(d.report);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [qs]);

  useEffect(() => {
    loadShifts().catch(() => {});
  }, [loadShifts, openShift?.id]);
  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const t = report?.totals;
  const f = report?.filtered_sales;

  async function copySummary() {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(reportToWhatsApp(report));
      toast.show("Resumen copiado. Pégalo en WhatsApp.");
    } catch {
      toast.show("No se pudo copiar. Intenta de nuevo.");
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Barra de herramientas */}
      <Card className="no-print flex flex-col gap-3 p-3 xl:flex-row xl:items-center">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center xl:flex-1">
          <select
            aria-label="Turno a revisar"
            value={shiftId}
            onChange={(e) => setShiftId(e.target.value)}
            className={cx(inputClass, "sm:w-60")}
          >
            <option value="">Turno de hoy</option>
            {shifts.map((s) => (
              <option key={s.id} value={s.id}>
                {formatBusinessDate(s.business_date)} · {s.opened_by} · {s.status === "open" ? "Abierto" : "Cerrado"}
              </option>
            ))}
          </select>
          <div className="sm:w-[22rem]">
            <Segmented<ChannelFilter>
              label="Filtrar por canal"
              value={channel}
              onChange={setChannel}
              options={[
                { value: "all", label: "Todos" },
                { value: "counter", label: "Mostrador" },
                { value: "whatsapp", label: "WhatsApp" },
                { value: "app", label: "App" },
              ]}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/reports/csv${qs ? `?${qs}` : ""}`}
            className={cx(
              "inline-flex h-10 items-center rounded-xl border border-pos-slate/30 bg-pos-card px-4 text-sm font-medium hover:border-pos-header hover:bg-pos-bg",
              !report && "pointer-events-none opacity-50",
            )}
          >
            Exportar CSV
          </a>
          <Button onClick={copySummary} disabled={!report}>
            Copiar resumen para WhatsApp
          </Button>
          <Button variant="dark" onClick={() => window.print()} disabled={!report}>
            Imprimir cierre
          </Button>
        </div>
      </Card>

      {error && <Alert tone="error">{error}</Alert>}
      {!loading && !report && !error && (
        <Card>
          <Empty>Todavía no hay turnos. Abre el primero en AJUSTES.</Empty>
        </Card>
      )}

      {report && t && f && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h1 className="text-lg font-semibold">
              <span className="print-only text-sm font-normal text-pos-slate">ORDINA · Sandra Empanadas</span>
              Cierre del {formatBusinessDate(report.shift.business_date)}
            </h1>
            <p className="text-sm text-pos-slate">
              Abrió {report.shift.opened_by} · {formatDateTime(report.shift.opened_at)} ·{" "}
              <span className="font-semibold text-pos-ink">{report.shift.status === "open" ? "Turno abierto" : "Turno cerrado"}</span>
              {report.channel && <> · Canal: {CHANNEL_LABEL[report.channel]}</>}
            </p>
          </div>

          <div className={cx("grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4", loading && "opacity-60")}>
            <Kpi label="Ventas totales" value={formatRD(f.total_cents)} sub={`${f.count} ${f.count === 1 ? "venta pagada" : "ventas pagadas"}`} />
            <Kpi label="Gastos totales" value={formatRD(t.expenses_total_cents)} sub={`Caja ${formatRD(t.expenses_cash_cents)}`} />
            <Kpi
              label="Efectivo esperado en caja"
              value={formatRD(t.expected_cash_cents)}
              sub={report.channel ? "Todo el turno (sin filtro de canal)" : `Fondo inicial ${formatRD(t.opening_cash_cents)}`}
            />
            <Kpi label="Ventas por transferencia" value={formatRD(f.transfer_cents)} />
          </div>

          <Card className="print-card">
            <CardTitle>Ingresos vs gastos</CardTitle>
            <div className="p-5">
              <IncomeExpenseChart hourly={report.hourly} />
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
              <CardTitle>Cuadre general</CardTitle>
              <dl className="divide-y divide-pos-slate/10 text-sm">
                {[
                  ["Fondo inicial", t.opening_cash_cents],
                  ["Ventas en efectivo", t.sales_cash_cents],
                  ["Ventas por transferencia", t.sales_transfer_cents],
                  ["Gastos de caja", -t.expenses_cash_cents],
                  ["Gastos por transferencia", -t.expenses_transfer_cents],
                ].map(([label, value]) => (
                  <div key={label as string} className="flex justify-between px-5 py-2.5">
                    <dt className="text-pos-slate">{label}</dt>
                    <dd className="tabular-nums">{formatRD(value as number)}</dd>
                  </div>
                ))}
                <div className="flex justify-between px-5 py-2.5 font-semibold">
                  <dt>Efectivo esperado en caja</dt>
                  <dd className="tabular-nums">{formatRD(t.expected_cash_cents)}</dd>
                </div>
                <div className="flex justify-between px-5 py-2.5 font-semibold">
                  <dt>Balance neto del día</dt>
                  <dd className="tabular-nums">{formatRD(t.net_balance_cents)}</dd>
                </div>
              </dl>
              {report.by_category.length > 0 && (
                <div className="border-t border-pos-slate/15 px-5 py-4">
                  <p className="mb-2 text-xs font-semibold tracking-[0.08em] text-pos-slate uppercase">Gastos por categoría</p>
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

            {report.shift.status === "open" ? (
              <CloseShiftForm
                report={report}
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

function CloseShiftForm({ report, onClosed }: { report: Report; onClosed: () => Promise<void> }) {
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
        className="flex flex-col gap-4 p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (!closedBy.trim()) return setError("Escribe quién cierra.");
          if (countedCents === null) return setError("Escribe el efectivo contado (máximo 2 decimales).");
          setBusy(true);
          try {
            await api(`/api/shifts/${report.shift.id}/close`, {
              body: { closed_by: closedBy.trim(), counted_cash_cents: countedCents, closing_note: note.trim() || null },
            });
            await onClosed();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Cierra">{(id) => <Input id={id} value={closedBy} onChange={(e) => setClosedBy(e.target.value)} maxLength={100} />}</Field>
        <Field label="Efectivo real contado">{(id) => <MoneyInput id={id} value={counted} onChange={(e) => setCounted(e.target.value)} />}</Field>
        <div className="grid grid-cols-2 gap-3 rounded-xl bg-pos-bg p-3 text-sm">
          <div>
            <p className="text-xs text-pos-slate">Esperado en caja</p>
            <p className="font-semibold tabular-nums">{formatRD(expected)}</p>
          </div>
          <div>
            <p className="text-xs text-pos-slate">Diferencia</p>
            <p className="font-semibold tabular-nums" aria-live="polite">
              {countedCents === null ? "—" : describeDifference(countedCents - expected)}
            </p>
          </div>
        </div>
        <Field label="Nota de cierre (opcional)">{(id) => <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} />}</Field>
        {error && <Alert tone="error">{error}</Alert>}
        <p className="text-xs text-pos-slate">Al cerrar, el turno ya no acepta ventas, gastos ni anulaciones.</p>
        <Button type="submit" variant="primary" size="lg" disabled={busy} className="w-full">
          {busy ? "Cerrando…" : "Confirmar cierre"}
        </Button>
      </form>
    </Card>
  );
}

function SavedClosing({ report }: { report: Report }) {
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
    ["Gastos de caja", formatRD(c.expenses_cash_cents)],
    ["Gastos por transferencia", formatRD(c.expenses_transfer_cents)],
    ["Efectivo esperado", formatRD(c.expected_cash_cents)],
    ["Efectivo contado", formatRD(c.counted_cash_cents)],
  ];
  return (
    <Card className="print-card">
      <CardTitle>Cierre guardado</CardTitle>
      <dl className="divide-y divide-pos-slate/10 text-sm">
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
      {c.closing_note && <p className="border-t border-pos-slate/15 px-5 py-3 text-sm text-pos-slate">Nota: {c.closing_note}</p>}
    </Card>
  );
}
