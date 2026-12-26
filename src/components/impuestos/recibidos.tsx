"use client";

import { Check, RefreshCw, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { api } from "@/lib/client";
import { ECF_TYPES, type EcfType } from "@/lib/dgii";
import type { ReceivedDocument } from "@/lib/fiscal/receivedService";
import { formatTaxId } from "@/lib/fiscal/tax-id";
import { formatRD } from "@/lib/money";
import { Alert, Badge, Button, Card, CardTitle, Empty, Field, Textarea } from "../ui";
import { ClassificationFields, FormDialog, isoToText, newClassification, readClassification, Rows, type TabProps, useLoad } from "./shared";

const DGII_LABEL = {
  NOT_SENT: { label: "Sin avisar a la DGII", tone: "warn" },
  ACCEPTED: { label: "DGII avisada", tone: "ok" },
  REJECTED: { label: "La DGII no aceptó el aviso", tone: "danger" },
  ERROR: { label: "Falta avisar a la DGII", tone: "warn" },
} as const;

/** e-CF de proveedores: se carga el XML y se aprueba o se rechaza (ACECF). */
export function Recibidos({ notify, refreshSetup }: TabProps) {
  const { data, error, reload } = useLoad<{ received: ReceivedDocument[] }>("/api/fiscal/received");
  const [uploading, setUploading] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [deciding, setDeciding] = useState<{ doc: ReceivedDocument; approve: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function upload(files: FileList) {
    setUploading(true);
    const failed: string[] = [];
    let loaded = 0;
    for (const file of Array.from(files)) {
      const body = new FormData();
      body.append("file", file);
      try {
        await api("/api/fiscal/received", { body });
        loaded += 1;
      } catch (e) {
        failed.push(`${file.name}: ${(e as Error).message}`);
      }
    }
    setProblems(failed);
    if (loaded > 0) notify(loaded === 1 ? "Comprobante cargado" : `${loaded} comprobantes cargados`);
    setUploading(false);
    if (input.current) input.current.value = "";
    await reload();
  }

  async function resend(doc: ReceivedDocument) {
    try {
      const d = await api<{ received: ReceivedDocument }>(`/api/fiscal/received/${doc.id}/approval`, { body: { resend: true } });
      notify(d.received.dgii_status === "ACCEPTED" ? "La DGII recibió la respuesta" : (d.received.dgii_message ?? "No se pudo avisar a la DGII"));
      await reload();
    } catch (e) {
      notify((e as Error).message);
    }
  }

  return (
    <Card className="min-w-0">
      <CardTitle
        action={
          <>
            <input ref={input} type="file" accept=".xml,text/xml,application/xml" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => e.target.files?.length && upload(e.target.files)} />
            <Button size="sm" variant="primary" disabled={uploading} onClick={() => input.current?.click()}>
              <Upload aria-hidden /> {uploading ? "Cargando…" : "Cargar XML"}
            </Button>
          </>
        }
      >
        Facturas electrónicas de proveedores
      </CardTitle>
      {problems.length > 0 && (
        <div className="p-4">
          <Alert tone="error">
            {problems.map((p) => (
              <p key={p} className="break-words">
                {p}
              </p>
            ))}
          </Alert>
        </div>
      )}
      {error ? (
        <div className="p-4">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : !data ? (
        <Empty>Cargando…</Empty>
      ) : data.received.length === 0 ? (
        <Empty>Carga aquí el archivo XML que te envía el proveedor para aprobarlo o rechazarlo.</Empty>
      ) : (
        <ul className="divide-y divide-pos-line">
          {data.received.map((d) => (
            <li key={d.id} className="flex flex-col gap-3 px-5 py-4 text-sm sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold">{d.encf}</span>
                  {d.approval_status === "PENDING" ? <Badge tone="warn">Por responder</Badge> : <Badge tone={d.approval_status === "APPROVED" ? "ok" : "danger"}>{d.approval_status === "APPROVED" ? "Aprobado" : "Rechazado"}</Badge>}
                  {d.approval_status !== "PENDING" && <Badge tone={DGII_LABEL[d.dgii_status].tone}>{DGII_LABEL[d.dgii_status].label}</Badge>}
                </p>
                <p className="mt-0.5 text-[13px] break-words text-pos-slate">
                  {isoToText(d.issued_on)} · {d.issuer_name} · {formatTaxId(d.issuer_rnc)} · {ECF_TYPES[d.doc_type as EcfType] ?? d.doc_type}
                </p>
                <p className="text-[13px] text-pos-slate">
                  Total <span className="font-semibold text-pos-ink tabular-nums">{formatRD(d.total_cents)}</span> · ITBIS {formatRD(d.itbis_cents)}
                </p>
                {d.rejection_reason && <p className="text-[13px] break-words">Motivo: {d.rejection_reason}</p>}
                {d.dgii_message && d.dgii_status !== "ACCEPTED" && <p className="text-[13px] break-words text-pos-slate">{d.dgii_message}</p>}
              </div>
              {d.approval_status === "PENDING" ? (
                <div className="flex gap-2">
                  <Button size="sm" variant="primary" onClick={() => setDeciding({ doc: d, approve: true })}>
                    <Check aria-hidden /> Aprobar
                  </Button>
                  <Button size="sm" onClick={() => setDeciding({ doc: d, approve: false })}>
                    <X aria-hidden /> Rechazar
                  </Button>
                </div>
              ) : (
                d.dgii_status !== "ACCEPTED" && (
                  <Button size="sm" className="self-start sm:self-center" onClick={() => resend(d)}>
                    <RefreshCw aria-hidden /> Avisar otra vez
                  </Button>
                )
              )}
            </li>
          ))}
        </ul>
      )}
      {deciding && (
        <DecideDialog
          {...deciding}
          onClose={() => setDeciding(null)}
          onDone={async (message) => {
            setDeciding(null);
            notify(message);
            await Promise.all([reload(), refreshSetup()]);
          }}
        />
      )}
    </Card>
  );
}

function DecideDialog({ doc, approve, onClose, onDone }: { doc: ReceivedDocument; approve: boolean; onClose: () => void; onDone: (message: string) => Promise<void> }) {
  const [classification, setClassification] = useState(newClassification);
  const [reason, setReason] = useState("");
  return (
    <FormDialog
      size={approve ? "lg" : "md"}
      title={`${approve ? "Aprobar" : "Rechazar"} ${doc.encf}`}
      submitLabel={approve ? "Aprobar" : "Rechazar"}
      danger={!approve}
      onClose={onClose}
      onSubmit={async () => {
        if (!approve && !reason.trim()) throw new Error("Escribe el motivo del rechazo.");
        await api(`/api/fiscal/received/${doc.id}/approval`, { body: approve ? { approve, ...readClassification(classification) } : { approve, rejection_reason: reason.trim() } });
        await onDone(approve ? "Aprobado y guardado en Compras" : "Comprobante rechazado");
      }}
    >
      <Rows
        rows={[
          { label: "Proveedor", value: doc.issuer_name },
          { label: "ITBIS", cents: doc.itbis_cents },
          { label: "Total", cents: doc.total_cents, strong: true },
        ]}
      />
      {approve ? (
        <ClassificationFields value={classification} onChange={setClassification} />
      ) : (
        <Field label="Motivo del rechazo">{(id) => <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={250} autoFocus />}</Field>
      )}
      <p className="text-xs text-pos-slate">La respuesta se envía firmada a la DGII y no se puede cambiar después.</p>
    </FormDialog>
  );
}
