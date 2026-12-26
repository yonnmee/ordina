"use client";

import { FileText, Printer } from "lucide-react";
import { useState } from "react";
import { PAYMENT_KEYS, PAYMENT_LABELS } from "@/lib/fiscal/types";
import type { ZView } from "@/lib/fiscal/zReport";
import { formatRD } from "@/lib/money";
import { businessDateToday, formatBusinessDate } from "@/lib/time";
import type { Shift } from "@/lib/types";
import { Alert, Badge, Card, CardTitle, Empty, Input, Segmented, Select } from "../ui";
import { FileLink, Rows, type TabProps, useLoad } from "./shared";

/** Cierre diario (Reporte Z): se guarda numerado al cerrar cada turno; también se puede ver el día completo. */
export function CierreZ(_props: TabProps) {
  const { data } = useLoad<{ shifts: Shift[] }>("/api/shifts");
  const [mode, setMode] = useState<"shift" | "date">("shift");
  const [shiftId, setShiftId] = useState("");
  const [date, setDate] = useState(businessDateToday());
  const shifts = data?.shifts ?? [];
  const selected = shiftId || shifts[0]?.id;
  const query = mode === "date" ? date && `date=${date}` : selected && `shift_id=${selected}`;
  return (
    <Card className="min-w-0">
      <CardTitle>Cierre diario (Reporte Z)</CardTitle>
      <div className="flex flex-col gap-3 border-b border-pos-line p-4 sm:flex-row sm:px-5">
        <div className="sm:w-64">
          <Segmented label="Ver" value={mode} onChange={setMode} options={[{ value: "shift", label: "Un turno" }, { value: "date", label: "Todo el día" }]} />
        </div>
        {mode === "date" ? (
          <Input type="date" aria-label="Fecha" value={date} max={businessDateToday()} onChange={(e) => setDate(e.target.value)} className="sm:w-48" />
        ) : (
          <Select aria-label="Turno" value={selected ?? ""} onChange={(e) => setShiftId(e.target.value)} className="sm:w-80">
            {shifts.length === 0 && <option value="">Sin turnos</option>}
            {shifts.map((s) => (
              <option key={s.id} value={s.id}>
                {formatBusinessDate(s.business_date)} · {s.opened_by} · {s.status === "open" ? "Abierto" : "Cerrado"}
              </option>
            ))}
          </Select>
        )}
      </div>
      {query ? <ZDetail query={query} /> : <Empty>Todavía no hay turnos.</Empty>}
    </Card>
  );
}

function ZDetail({ query }: { query: string }) {
  const url = `/api/fiscal/z-report?${query}`;
  const { data, error } = useLoad<ZView & { z_numbers?: number[] }>(url);
  if (error) {
    return (
      <div className="p-4">
        <Alert tone="error">{error}</Alert>
      </div>
    );
  }
  if (!data) return <Empty>Cargando…</Empty>;
  const { report: r, stored } = data;
  return (
    <div className="flex flex-col gap-5 p-5">
      <div className="flex flex-wrap items-center gap-2">
        {stored ? <Badge tone="ok">Reporte Z n.º {stored.z_number}</Badge> : <Badge>{query.startsWith("date") ? "Resumen del día" : "Vista previa, sin número"}</Badge>}
        {stored && !stored.is_intact && <Badge tone="danger">El reporte guardado fue alterado</Badge>}
        {(data.z_numbers ?? []).length > 0 && <Badge>Incluye los Z {data.z_numbers!.join(", ")}</Badge>}
        {r.contingency_count > 0 && <Badge tone="warn">{r.contingency_count} en contingencia</Badge>}
        {r.pending_dgii_count > 0 && <Badge tone="warn">{r.pending_dgii_count} por enviar a la DGII</Badge>}
      </div>
      {r.kinds.length > 0 && (
        <ul className="divide-y divide-pos-line rounded-2xl border border-pos-edge">
          {r.kinds.map((k) => (
            <li key={k.type} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-semibold">
                  {k.type} · {k.label}
                </p>
                <p className="text-[13px] break-words text-pos-slate">
                  {k.issued} {k.issued === 1 ? "emitido" : "emitidos"}{k.voided > 0 ? `, ${k.voided} ${k.voided === 1 ? "anulado" : "anulados"}` : ""} · {k.first_ncf}
                  {k.last_ncf !== k.first_ncf && ` a ${k.last_ncf}`}
                </p>
              </div>
              <span className="shrink-0 font-semibold tabular-nums">{formatRD(k.total_cents)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <section>
          <h3 className="mb-1 text-sm font-semibold">Ventas con comprobante</h3>
          <Rows
            rows={[
              { label: "Gravado 18 %", cents: r.sales.taxed18_cents },
              { label: "ITBIS 18 %", cents: r.sales.itbis18_cents },
              { label: "Gravado 16 %", cents: r.sales.taxed16_cents },
              { label: "ITBIS 16 %", cents: r.sales.itbis16_cents },
              { label: "Exento", cents: r.sales.exempt_cents },
              { label: "Total", cents: r.sales.total_cents, strong: true },
            ]}
          />
        </section>
        <section>
          <h3 className="mb-1 text-sm font-semibold">Formas de pago</h3>
          <Rows
            rows={[
              ...PAYMENT_KEYS.filter((k) => r.payments[k] !== 0).map((k) => ({ label: PAYMENT_LABELS[k], cents: r.payments[k] })),
              { label: `Ventas sin comprobante (${r.without_receipt.count})`, cents: r.without_receipt.total_cents },
            ]}
          />
        </section>
        <section>
          <h3 className="mb-1 text-sm font-semibold">Caja</h3>
          <Rows
            rows={[
              { label: "Fondo inicial", cents: r.cash.opening_cents },
              { label: "Ventas en efectivo", cents: r.cash.sales_cents },
              { label: "Gastos de caja", cents: r.cash.expenses_cents },
              { label: "Debe haber", cents: r.cash.expected_cents, strong: true },
              ...(r.cash.counted_cents === null
                ? []
                : [
                    { label: "Contado", cents: r.cash.counted_cents },
                    { label: "Diferencia", cents: r.cash.difference_cents ?? 0, strong: true },
                  ]),
            ]}
          />
        </section>
      </div>
      <div className="flex flex-wrap gap-2">
        <FileLink print href={`${url}&format=html&print=1`}>
          <Printer aria-hidden /> Imprimir
        </FileLink>
        <FileLink href={`${url}&format=pdf`}>
          <FileText aria-hidden /> PDF
        </FileLink>
      </div>
    </div>
  );
}
