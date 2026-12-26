"use client";

import { CircleStop, RefreshCw, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/client";
import { DGII_STATUS_LABEL, type DgiiStatus, formatNcf, type NcfSeries, VOID_CODES, type VoidCode } from "@/lib/fiscal/types";
import { formatRD } from "@/lib/money";
import { formatDateTime } from "@/lib/time";
import { Alert, Badge, Button, Card, CardTitle, Empty, Field, Input } from "../ui";
import { FormDialog, isoToText, type TabProps, useLoad } from "./shared";

type QueueRow = {
  id: string;
  ncf: string;
  total_cents: number;
  status: "PENDING" | "PROCESSING" | "DONE" | "FAILED" | "CANCELLED";
  attempts: number;
  last_error: string | null;
  created_at: string;
  result_ncf: string | null;
};
type RangeVoid = { id: string; series: NcfSeries; doc_type: string; number_from: number; number_to: number; void_code: VoidCode; voided_on: string; dgii_status: DgiiStatus; dgii_message: string | null };
type Data = { contingency: { source: "CONNECTION" | "CERTIFICATE" | "MANUAL"; since: string; reason: string | null } | null; queue: QueueRow[]; range_voids: RangeVoid[] };

const QUEUE_STATUS = {
  PENDING: { label: "En espera", tone: "warn" },
  PROCESSING: { label: "Procesando", tone: "brand" },
  DONE: { label: "Listo", tone: "ok" },
  FAILED: { label: "Necesita revisión", tone: "danger" },
  CANCELLED: { label: "Cancelado", tone: "neutral" },
} as const;

/** Conexión con la DGII, contingencia y su cola, y números anulados. */
export function Envios({ profile, notify, refreshSetup }: TabProps) {
  const { data, error, reload } = useLoad<Data>("/api/fiscal/contingency");
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [reason, setReason] = useState("");
  const electronic = profile.fiscal_mode === "ELECTRONIC";
  const refresh = () => Promise.all([reload(), refreshSetup()]);

  async function run(work: () => Promise<string>) {
    setBusy(true);
    try {
      notify(await work());
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!data) {
    return (
      <Card>
        <Empty>Cargando…</Empty>
      </Card>
    );
  }
  const { contingency, queue, range_voids } = data;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card className="min-w-0 self-start">
        <CardTitle
          action={
            electronic && (
              <Button size="sm" variant="primary" disabled={busy} onClick={() => run(async () => (await api<{ message: string }>("/api/fiscal/sync", { method: "POST" })).message)}>
                <RefreshCw aria-hidden /> {busy ? "Probando…" : "Probar y enviar"}
              </Button>
            )
          }
        >
          Conexión con la DGII
        </CardTitle>
        <div className="flex flex-col gap-3 p-5 text-sm">
          {!electronic ? (
            <p className="text-pos-slate">En modo tradicional no se envía nada en línea: los reportes van en los archivos 606, 607 y 608.</p>
          ) : contingency ? (
            <>
              <div className="flex items-start gap-2 rounded-2xl bg-pos-amber-soft px-4 py-3 text-pos-amber-ink">
                <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold">En contingencia desde el {formatDateTime(contingency.since)}</p>
                  {contingency.reason && <p className="break-words">{contingency.reason}</p>}
                </div>
              </div>
              <p className="text-pos-slate">
                {profile.contingency_policy === "SERIE_B"
                  ? "Las ventas salen con serie B marcada como contingencia. Al volver la conexión, cada una se reemplaza sola por su e-CF."
                  : "Las ventas salen con su e-CF firmado y se envían solas al volver la conexión."}{" "}
                Avisa a la DGII en la Oficina Virtual si la contingencia se alarga.
              </p>
              <Button
                className="self-start"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api("/api/fiscal/contingency", { body: { active: false } });
                    return "Contingencia terminada";
                  })
                }
              >
                <CircleStop aria-hidden /> Terminar contingencia
              </Button>
            </>
          ) : (
            <>
              <p className="flex items-center gap-2">
                <Badge tone="ok">Normal</Badge> Los comprobantes se envían al momento.
              </p>
              <Button className="self-start" onClick={() => setStarting(true)}>
                <TriangleAlert aria-hidden /> Activar contingencia a mano
              </Button>
            </>
          )}
        </div>
      </Card>

      <Card className="min-w-0 self-start">
        <CardTitle>Cola de contingencia</CardTitle>
        {queue.length === 0 ? (
          <Empty>No hay comprobantes en cola.</Empty>
        ) : (
          <ul className="divide-y divide-pos-line">
            {queue.map((q) => (
              <li key={q.id} className="flex items-start gap-3 px-5 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold">{q.ncf}</span>
                    <Badge tone={QUEUE_STATUS[q.status].tone}>{QUEUE_STATUS[q.status].label}</Badge>
                  </p>
                  <p className="mt-0.5 text-[13px] text-pos-slate">
                    {formatDateTime(q.created_at)}
                    {q.result_ncf ? ` · Reemplazado por ${q.result_ncf}` : ""}
                    {q.attempts > 1 ? ` · ${q.attempts} intentos` : ""}
                  </p>
                  {q.last_error && q.status !== "DONE" && q.status !== "CANCELLED" && <p className="text-[13px] break-words">{q.last_error}</p>}
                </div>
                <span className="shrink-0 font-semibold tabular-nums">{formatRD(Number(q.total_cents))}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {range_voids.length > 0 && (
        <Card className="min-w-0 self-start">
          <CardTitle>Números anulados sin usar</CardTitle>
          <ul className="divide-y divide-pos-line">
            {range_voids.map((v) => (
              <li key={v.id} className="px-5 py-3 text-sm">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold break-all">
                    {formatNcf(v.series, v.doc_type, Number(v.number_from))}
                    {Number(v.number_to) > Number(v.number_from) && ` a ${formatNcf(v.series, v.doc_type, Number(v.number_to))}`}
                  </span>
                  {v.series === "E" && <Badge tone={v.dgii_status === "ACCEPTED" ? "ok" : v.dgii_status === "REJECTED" ? "danger" : "warn"}>{DGII_STATUS_LABEL[v.dgii_status]}</Badge>}
                </p>
                <p className="mt-0.5 text-[13px] text-pos-slate">
                  {isoToText(v.voided_on)} · {VOID_CODES[v.void_code]}
                </p>
                {v.dgii_message && v.dgii_status !== "ACCEPTED" && <p className="text-[13px] break-words">{v.dgii_message}</p>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {starting && (
        <FormDialog
          title="Activar contingencia"
          submitLabel="Activar"
          onClose={() => setStarting(false)}
          onSubmit={async () => {
            if (!reason.trim()) throw new Error("Escribe el motivo.");
            await api("/api/fiscal/contingency", { body: { active: true, reason: reason.trim() } });
            setStarting(false);
            setReason("");
            notify("Contingencia activada");
            await refresh();
          }}
        >
          <p className="text-sm text-pos-slate">Úsala cuando la DGII anuncie una interrupción. Sigue activa hasta que la termines.</p>
          <Field label="Motivo">{(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} autoFocus />}</Field>
        </FormDialog>
      )}
    </div>
  );
}
