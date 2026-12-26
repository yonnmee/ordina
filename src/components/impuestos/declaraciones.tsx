"use client";

import { Check, Download, FileSpreadsheet, FileText, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/client";
import type { ConsumerSummary, ExportResult, Format } from "@/lib/fiscal/dgiiTxtExporter";
import { type It1Adjustments, type It1Report, settlementRows } from "@/lib/fiscal/it1ReportService";
import { PAYMENT_KEYS, PAYMENT_LABELS } from "@/lib/fiscal/types";
import { centsToPlain, formatRD } from "@/lib/money";
import { Alert, Badge, Button, Card, CardTitle, cx, Empty, Field, MoneyInput } from "../ui";
import { centsOf, FileLink, FormDialog, Rows, type TabProps, useLoad } from "./shared";

/** Lo que se presenta cada mes: archivos 606, 607 y 608, y el reporte de apoyo del IT-1. */
export function Declaraciones(props: TabProps) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-3">
        <ExportCard format="606" title="606 · Compras y gastos" {...props} />
        <ExportCard format="607" title="607 · Ventas" {...props} />
        <ExportCard format="608" title="608 · Anulados" {...props} />
      </div>
      <It1 {...props} />
    </div>
  );
}

function ExportCard({ format, title, period }: TabProps & { format: Format; title: string }) {
  const url = `/api/fiscal/exports/${format}?period=${period}`;
  const { data, error } = useLoad<ExportResult & { consumer_summary?: ConsumerSummary }>(url);
  const summary = data?.consumer_summary;
  return (
    <Card className="flex min-w-0 flex-col">
      <CardTitle action={data && !data.required && <Badge>No obligatorio con e-CF</Badge>}>{title}</CardTitle>
      <div className="flex flex-1 flex-col gap-3 p-5 text-sm">
        {error ? (
          <Alert tone="error">{error}</Alert>
        ) : !data ? (
          <p className="text-pos-slate">Cargando…</p>
        ) : (
          <>
            <p>
              <span className="text-2xl font-bold tabular-nums">{data.rows.length}</span> <span className="text-pos-slate">{data.rows.length === 1 ? "registro" : "registros"}</span>
            </p>
            {data.errors.length > 0 && (
              <Alert tone="error">
                <p>Corrige esto antes de descargar:</p>
                <ul className="mt-1 list-disc pl-4 font-normal">
                  {data.errors.slice(0, 8).map((e, i) => (
                    <li key={i} className="break-words">
                      {e.ncf}: {e.message}
                    </li>
                  ))}
                  {data.errors.length > 8 && <li>y {data.errors.length - 8} más.</li>}
                </ul>
              </Alert>
            )}
            {data.warnings.map((w) => (
              <p key={w} className="text-[13px] text-pos-slate">
                {w}
              </p>
            ))}
            {data.errors.length === 0 && data.warnings.length === 0 && data.rows.length > 0 && (
              <p className="flex items-center gap-1.5 text-pos-ok-ink">
                <Check aria-hidden className="h-4 w-4" /> Sin errores
              </p>
            )}
            {summary && summary.count > 0 && (
              <details className="rounded-2xl border border-pos-edge px-4 py-3">
                <summary className="cursor-pointer font-medium">Resumen de consumo ({summary.count} facturas)</summary>
                <p className="mt-2 text-[13px] text-pos-slate">Las de menos de RD$ 250,000 se escriben sumadas en la Oficina Virtual, no van en el archivo.</p>
                <Rows
                  rows={[
                    { label: "Monto sin ITBIS", cents: summary.amount_cents },
                    { label: "ITBIS", cents: summary.itbis_cents },
                    ...PAYMENT_KEYS.filter((k) => summary.payments[k] !== 0).map((k) => ({ label: PAYMENT_LABELS[k], cents: summary.payments[k] })),
                    { label: "Total", cents: summary.total_cents, strong: true },
                  ]}
                />
                <a href={`${url}&download=summary`} className="mt-1 inline-block font-semibold text-pos-link underline underline-offset-2">
                  Descargar resumen
                </a>
              </details>
            )}
            <div className="mt-auto flex flex-col gap-2 pt-1">
              <FileLink href={`${url}&download=1`} disabled={data.errors.length > 0}>
                <Download aria-hidden /> Descargar TXT
              </FileLink>
              {data.errors.length === 0 && (
                <a href={`${url}&download=1&control=0`} className="text-center text-xs text-pos-slate underline underline-offset-2 hover:text-pos-ink">
                  Descargar sin la primera línea de control
                </a>
              )}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

function It1({ period, notify }: TabProps) {
  const url = `/api/fiscal/it1?period=${period}`;
  const { data, error, reload } = useLoad<It1Report & { adjustments: It1Adjustments }>(url);
  const [editing, setEditing] = useState(false);
  return (
    <Card className="min-w-0">
      <CardTitle
        action={
          <div className="flex flex-wrap gap-2">
            <Button size="md" onClick={() => setEditing(true)} disabled={!data}>
              <SlidersHorizontal aria-hidden /> Ajustes del mes
            </Button>
            <FileLink href={`${url}&format=xlsx`}>
              <FileSpreadsheet aria-hidden /> Excel
            </FileLink>
            <FileLink href={`${url}&format=pdf`}>
              <FileText aria-hidden /> PDF
            </FileLink>
          </div>
        }
      >
        Apoyo para el IT-1 y su Anexo A
      </CardTitle>
      {error ? (
        <div className="p-4">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : !data ? (
        <Empty>Cargando…</Empty>
      ) : (
        <div className="flex flex-col gap-6 p-5">
          <ul className="flex flex-col gap-1 text-[13px] text-pos-slate">
            {data.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <section className="min-w-0">
            <h3 className="mb-1 text-sm font-semibold">Ventas por tipo de comprobante</h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-pos-slate">
                    <th className="py-2 pr-3 font-medium">Tipo</th>
                    <th className="px-3 py-2 text-right font-medium">Cantidad</th>
                    <th className="px-3 py-2 text-right font-medium">Sin ITBIS</th>
                    <th className="px-3 py-2 text-right font-medium">ITBIS</th>
                    <th className="py-2 pl-3 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pos-line">
                  {data.by_kind.map((k) => {
                    const sign = k.sign === -1 && k.count > 0 ? "−" : "";
                    return (
                      <tr key={k.kind} className={cx(k.count === 0 && "text-pos-slate")}>
                        <td className="py-2.5 pr-3">
                          {k.label} <span className="text-xs whitespace-nowrap text-pos-slate">{k.types}</span>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{k.count}</td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                          {sign}
                          {formatRD(k.net_cents)}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                          {sign}
                          {formatRD(k.itbis18_cents + k.itbis16_cents)}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-semibold whitespace-nowrap tabular-nums">
                          {sign}
                          {formatRD(k.total_cents)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
          <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
            <section>
              <h3 className="mb-1 text-sm font-semibold">Liquidación preliminar del ITBIS</h3>
              <Rows
                rows={settlementRows(data.settlement).map((r) => ({
                  label: (
                    <>
                      {r.label} {r.box && <span className="text-xs font-normal whitespace-nowrap text-pos-slate">casilla {r.box}</span>}
                    </>
                  ),
                  cents: r.cents,
                  strong: r.strong,
                }))}
              />
            </section>
            <section>
              <h3 className="mb-1 text-sm font-semibold">Ventas por forma de pago</h3>
              <Rows
                rows={[
                  ...PAYMENT_KEYS.map((k) => ({ label: PAYMENT_LABELS[k], cents: data.payments.net[k] })),
                  { label: "Total", cents: data.net.total_cents, strong: true },
                ]}
              />
              {data.settlement.withheld_to_suppliers_cents > 0 && (
                <p className="mt-3 text-[13px] text-pos-slate">Retuviste {formatRD(data.settlement.withheld_to_suppliers_cents)} de ITBIS a proveedores: se paga aparte y no entra en esta cuenta.</p>
              )}
            </section>
          </div>
        </div>
      )}
      {editing && data && (
        <AdjustmentsDialog
          period={period}
          current={data.adjustments}
          onClose={() => setEditing(false)}
          onDone={async () => {
            setEditing(false);
            notify("Ajustes guardados");
            await reload();
          }}
        />
      )}
    </Card>
  );
}

const ADJUSTMENTS: { key: keyof It1Adjustments; label: string }[] = [
  { key: "previous_credit_cents", label: "Saldo a favor del mes anterior" },
  { key: "card_withholding_cents", label: "ITBIS retenido por las tarjetas" },
  { key: "import_itbis_cents", label: "ITBIS pagado en Aduanas" },
  { key: "other_payments_cents", label: "Otros pagos a cuenta" },
];

function AdjustmentsDialog({ period, current, onClose, onDone }: { period: string; current: It1Adjustments; onClose: () => void; onDone: () => Promise<void> }) {
  const [values, setValues] = useState(() => Object.fromEntries(ADJUSTMENTS.map(({ key }) => [key, current[key] ? centsToPlain(current[key]) : ""])) as Record<keyof It1Adjustments, string>);
  return (
    <FormDialog
      title="Ajustes del mes"
      submitLabel="Guardar"
      onClose={onClose}
      onSubmit={async () => {
        await api("/api/fiscal/it1", { method: "PUT", body: { period, ...Object.fromEntries(ADJUSTMENTS.map(({ key, label }) => [key, centsOf(values[key], label)])) } });
        await onDone();
      }}
    >
      <p className="text-sm text-pos-slate">Montos que Ordina no conoce y que cambian lo que toca pagar.</p>
      {ADJUSTMENTS.map(({ key, label }) => (
        <Field key={key} label={label}>
          {(id) => <MoneyInput id={id} value={values[key]} onChange={(e) => setValues({ ...values, [key]: e.target.value })} />}
        </Field>
      ))}
    </FormDialog>
  );
}
