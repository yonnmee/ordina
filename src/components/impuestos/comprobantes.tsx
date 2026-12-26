"use client";

import { ChevronRight, FileCode2, FileText, Plus, Printer } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { Receipt, ReceiptLine } from "@/lib/fiscal/receipts";
import { ITBIS_REFUND_DAYS, refundsItbis } from "@/lib/fiscal/rules";
import { formatTaxId } from "@/lib/fiscal/tax-id";
import type { Indicator } from "@/lib/fiscal/tax";
import {
  CUSTOMER_TYPES,
  DGII_STATUS_LABEL,
  isPurchaseKind,
  isSaleKind,
  KINDS,
  PAYMENT_KEYS,
  PAYMENT_LABELS,
  type PaymentKey,
  RECEIPT_KINDS,
  SALE_KINDS,
  type SaleKind,
  VOID_CODES,
  type VoidCode,
} from "@/lib/fiscal/types";
import { formatRD } from "@/lib/money";
import { businessDateToday, formatDateTime } from "@/lib/time";
import { Alert, Badge, Button, Card, CardTitle, cx, Empty, Field, Input, Modal, MoneyInput, SearchInput, Select, Textarea } from "../ui";
import {
  centsOf,
  type DraftLine,
  FileLink,
  FormDialog,
  isoToText,
  ItbisSelect,
  LinesEditor,
  newLine,
  type Party,
  PartyFields,
  readLines,
  Rows,
  type TabProps,
  useLoad,
  VoidCodeSelect,
} from "./shared";

/** Estado del comprobante en una palabra: anulado, contingencia o lo que respondió la DGII. */
function ReceiptBadges({ receipt: r }: { receipt: Receipt }) {
  const tone = r.dgii_status === "ACCEPTED" ? "ok" : r.dgii_status === "REJECTED" ? "danger" : r.dgii_status === "CONDITIONAL" ? "warn" : "neutral";
  return (
    <>
      {r.status === "VOIDED" && <Badge tone="danger">Anulado</Badge>}
      {r.is_contingency && <Badge tone={r.replaced_by_receipt_id ? "neutral" : "warn"}>{r.replaced_by_receipt_id ? "Contingencia reemplazada" : "Contingencia"}</Badge>}
      {r.status === "ISSUED" && r.dgii_status !== "NOT_APPLICABLE" && <Badge tone={tone}>{DGII_STATUS_LABEL[r.dgii_status]}</Badge>}
    </>
  );
}

export function Comprobantes({ period, notify, refreshSetup }: TabProps) {
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const { data, error, reload } = useLoad<{ receipts: Receipt[]; has_more: boolean }>(`/api/fiscal/receipts?${new URLSearchParams({ period, kind, status, q: query })}`);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const changed = async () => {
    await Promise.all([reload(), refreshSetup()]);
  };

  return (
    <Card className="min-w-0">
      <CardTitle
        action={
          <Button size="sm" variant="primary" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> Nueva factura
          </Button>
        }
      >
        Comprobantes emitidos
      </CardTitle>
      <div className="flex flex-col gap-3 border-b border-pos-line p-4 sm:px-5 md:flex-row">
        <SearchInput label="Buscar por NCF, RNC o nombre" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select aria-label="Tipo de comprobante" value={kind} onChange={(e) => setKind(e.target.value)} className="md:w-52">
          <option value="">Todos los tipos</option>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {RECEIPT_KINDS[k].label}
            </option>
          ))}
        </Select>
        <Select aria-label="Estado" value={status} onChange={(e) => setStatus(e.target.value)} className="md:w-44">
          <option value="">Todos</option>
          <option value="ATTENTION">Por revisar</option>
          <option value="CONTINGENCY">Contingencia</option>
          <option value="VOIDED">Anulados</option>
        </Select>
      </div>
      {error ? (
        <div className="p-4">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : !data ? (
        <Empty>Cargando…</Empty>
      ) : data.receipts.length === 0 ? (
        <Empty>No hay comprobantes en este mes con esos filtros.</Empty>
      ) : (
        <ul className="divide-y divide-pos-line">
          {data.receipts.map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => setOpenId(r.id)} className="flex w-full items-center gap-3 px-5 py-3.5 text-left text-sm transition-colors hover:bg-pos-soft">
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-semibold">{r.ncf}</span>
                    <ReceiptBadges receipt={r} />
                  </span>
                  <span className="mt-0.5 block text-[13px] break-words text-pos-slate">
                    {formatDateTime(r.issued_at)} · {RECEIPT_KINDS[r.kind].label}
                    {r.party_name ? ` · ${r.party_name}` : ""}
                  </span>
                </span>
                <span className={cx("shrink-0 font-semibold tabular-nums", r.status === "VOIDED" && "text-pos-slate line-through")}>
                  {r.kind === "NOTA_CREDITO" ? "−" : ""}
                  {formatRD(r.total_cents)}
                </span>
                <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-pos-slate max-sm:hidden" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {data?.has_more && <p className="border-t border-pos-line px-5 py-3 text-center text-xs text-pos-slate">Se muestran los 200 más recientes. Usa el buscador para ver los demás.</p>}

      {openId && <Detail key={openId} id={openId} onOpen={setOpenId} onClose={() => setOpenId(null)} onChanged={changed} notify={notify} />}
      {creating && (
        <InvoiceDialog
          onClose={() => setCreating(false)}
          onDone={async (r) => {
            setCreating(false);
            notify(`Factura ${r.ncf} emitida`);
            await changed();
            setOpenId(r.id);
          }}
        />
      )}
    </Card>
  );
}

// ---------- Detalle ----------

type DetailData = {
  receipt: Receipt;
  lines: ReceiptLine[];
  related: Receipt[];
  transmissions: { service: string; outcome: string; http_status: number | null; response: string | null; created_at: string }[];
};
type Action = "credit" | "debit" | "void" | "withheld" | "reissue";

function Detail({ id, onOpen, onClose, onChanged, notify }: { id: string; onOpen: (id: string) => void; onClose: () => void; onChanged: () => Promise<void>; notify: (m: string) => void }) {
  const { data, error, reload } = useLoad<DetailData>(`/api/fiscal/receipts/${id}`);
  const [action, setAction] = useState<Action | null>(null);
  if (!data) {
    return (
      <Modal open title="Comprobante" onClose={onClose}>
        {error ? <Alert tone="error">{error}</Alert> : <Empty>Cargando…</Empty>}
      </Modal>
    );
  }
  const { receipt: r, lines, related, transmissions } = data;
  const done = async (message: string) => {
    setAction(null);
    notify(message);
    await Promise.all([reload(), onChanged()]);
  };
  const dialog = { receipt: r, onClose: () => setAction(null), onDone: done };
  if (action === "credit" || action === "debit") return <NoteDialog {...dialog} kind={action === "credit" ? "NOTA_CREDITO" : "NOTA_DEBITO"} />;
  if (action === "void") return <VoidReceiptDialog {...dialog} />;
  if (action === "withheld") return <WithheldDialog {...dialog} />;
  if (action === "reissue") return <ReissueDialog {...dialog} />;

  const active = r.status === "ISSUED";
  const rejected = r.dgii_status === "REJECTED";
  const canNote = active && !rejected && isSaleKind(r.kind) && !r.replaces_receipt_id;
  const canWithhold = active && (r.kind === "CREDITO_FISCAL" || r.kind === "GUBERNAMENTAL" || r.kind === "REGIMENES_ESPECIALES");
  const amounts: [string, number][] = [
    ["Gravado 18 %", r.taxed18_cents],
    ["ITBIS 18 %", r.itbis18_cents],
    ["Gravado 16 %", r.taxed16_cents],
    ["ITBIS 16 %", r.itbis16_cents],
    ["Gravado 0 %", r.taxed0_cents],
    ["Exento", r.exempt_cents],
    ["Descuento", r.discount_cents],
    ["ITBIS retenido", r.itbis_withheld_cents],
    ["ISR retenido", r.isr_withheld_cents],
  ];
  return (
    <Modal open size="lg" title={r.ncf} onClose={onClose}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="brand">{RECEIPT_KINDS[r.kind].label}</Badge>
          <ReceiptBadges receipt={r} />
        </div>
        {r.dgii_message && active && <Alert tone={rejected ? "error" : "info"}>{r.dgii_message}</Alert>}

        <div className="grid gap-x-8 sm:grid-cols-2">
          <Rows
            rows={[
              { label: "Emitido", value: formatDateTime(r.issued_at) },
              ...(r.sequence_expires_on ? [{ label: "Válido hasta", value: isoToText(r.sequence_expires_on) }] : []),
              ...(r.party_tax_id ? [{ label: isPurchaseKind(r.kind) ? "RNC o cédula del proveedor" : "RNC o cédula", value: formatTaxId(r.party_tax_id) }] : []),
              ...(r.party_name ? [{ label: "Nombre", value: r.party_name }] : []),
              ...(r.modified_ncf ? [{ label: "Modifica al", value: `${r.modified_ncf} (${isoToText(r.modified_issued_on)})` }] : []),
              ...(r.modification_reason ? [{ label: "Motivo", value: r.modification_reason }] : []),
              ...(r.kind === "NOTA_CREDITO" && !r.itbis_refundable ? [{ label: "ITBIS", value: `No se devuelve (más de ${ITBIS_REFUND_DAYS} días)` }] : []),
              ...(r.status === "VOIDED" ? [{ label: "Anulado", value: `${isoToText(r.voided_on)} · ${r.void_code ? VOID_CODES[r.void_code] : ""} · ${r.void_reason ?? ""}` }] : []),
              ...(r.security_code ? [{ label: "Código de seguridad", value: r.security_code }] : []),
            ]}
          />
          <Rows
            rows={[
              ...amounts.filter(([, cents]) => cents > 0).map(([label, cents]) => ({ label, cents: cents })),
              { label: "Total", cents: r.total_cents, strong: true },
              ...PAYMENT_KEYS.filter((k) => r.payments[k] > 0).map((k) => ({ label: PAYMENT_LABELS[k], cents: r.payments[k] })),
            ]}
          />
        </div>

        <ul className="divide-y divide-pos-line rounded-2xl border border-pos-edge">
          {lines.map((l) => (
            <li key={l.line_number} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-sm">
              <span className="min-w-0 break-words">
                {l.quantity}× {l.item_name}
              </span>
              <span className="shrink-0 tabular-nums">{formatRD(l.amount_cents)}</span>
            </li>
          ))}
        </ul>

        {related.length > 0 && (
          <div>
            <h3 className="mb-1.5 text-sm font-semibold">Comprobantes relacionados</h3>
            <ul className="flex flex-col gap-1.5">
              {related.map((x) => (
                <li key={x.id}>
                  <button type="button" onClick={() => onOpen(x.id)} className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-pos-soft px-4 py-2.5 text-left text-sm hover:bg-pos-fill">
                    <span className="font-semibold">{x.ncf}</span>
                    <span className="text-pos-slate">{x.replaces_receipt_id === r.id ? "Reemplaza a este" : RECEIPT_KINDS[x.kind].label}</span>
                    <span className="ml-auto tabular-nums">{formatRD(x.total_cents)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {transmissions.length > 0 && (
          <details className="rounded-2xl border border-pos-edge px-4 py-3 text-sm">
            <summary className="cursor-pointer font-medium">Historial con la DGII ({transmissions.length})</summary>
            <ul className="mt-2 divide-y divide-pos-line">
              {transmissions.map((t, i) => (
                <li key={i} className="py-2">
                  <p>
                    {formatDateTime(t.created_at)} · {t.service} · {t.outcome}
                    {t.http_status ? ` (${t.http_status})` : ""}
                  </p>
                  {t.response && <p className="line-clamp-3 text-xs break-all text-pos-slate">{t.response}</p>}
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="flex flex-wrap gap-2">
          <FileLink print href={`/api/fiscal/receipts/${r.id}/ticket?print=1`}>
            <Printer aria-hidden /> Imprimir
          </FileLink>
          <FileLink href={`/api/fiscal/receipts/${r.id}/ticket?format=pdf`}>
            <FileText aria-hidden /> PDF
          </FileLink>
          {r.series === "E" && (
            <FileLink href={`/api/fiscal/receipts/${r.id}/xml`}>
              <FileCode2 aria-hidden /> XML
            </FileLink>
          )}
          {r.dgii_sent_as === "RFCE" && (
            <FileLink href={`/api/fiscal/receipts/${r.id}/xml?kind=RFCE`}>
              <FileCode2 aria-hidden /> XML resumen
            </FileLink>
          )}
          {canNote && <Button onClick={() => setAction("credit")}>Nota de crédito</Button>}
          {canNote && <Button onClick={() => setAction("debit")}>Nota de débito</Button>}
          {canWithhold && <Button onClick={() => setAction("withheld")}>Retención del cliente</Button>}
          {active && rejected && (
            <Button variant="primary" onClick={() => setAction("reissue")}>
              Volver a emitir
            </Button>
          )}
          {active && !r.sale_id && !r.replaces_receipt_id && (
            <Button variant="ghost" className="text-pos-rose-ink" onClick={() => setAction("void")}>
              Anular
            </Button>
          )}
        </div>
        {active && r.sale_id && <p className="text-xs text-pos-slate">Este comprobante es de una venta de caja: para anularlo, anula la venta en Venta. Si el turno ya cerró, haz una nota de crédito.</p>}
      </div>
    </Modal>
  );
}

type ActionProps = { receipt: Receipt; onClose: () => void; onDone: (message: string) => Promise<void> };

function NoteDialog({ receipt, kind, onClose, onDone }: ActionProps & { kind: "NOTA_CREDITO" | "NOTA_DEBITO" }) {
  const credit = kind === "NOTA_CREDITO";
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [concept, setConcept] = useState("");
  const [indicator, setIndicator] = useState<Indicator>(1);
  const late = credit && !refundsItbis(receipt.issued_on, businessDateToday());
  return (
    <FormDialog
      title={`${RECEIPT_KINDS[kind].label} al ${receipt.ncf}`}
      submitLabel="Emitir nota"
      onClose={onClose}
      onSubmit={async () => {
        const cents = centsOf(amount, "Monto");
        if (!credit && cents <= 0) throw new Error("Escribe el monto de la nota.");
        if (!reason.trim()) throw new Error("Escribe el motivo de la nota.");
        const note = await api<{ ncf: string }>(`/api/fiscal/receipts/${receipt.id}/notes`, {
          body: { kind, amount_cents: cents || null, reason: reason.trim(), concept: concept.trim() ? { name: concept.trim(), billing_indicator: indicator } : null },
        });
        await onDone(`Nota ${note.ncf} emitida`);
      }}
    >
      {late && <Alert>Pasaron más de {ITBIS_REFUND_DAYS} días desde la factura: la nota rebaja la venta, pero no devuelve el ITBIS.</Alert>}
      <Field label="Monto con ITBIS" hint={credit ? `Déjalo vacío para acreditar todo lo que queda de ${formatRD(receipt.total_cents)}.` : `No puede pasar de ${formatRD(receipt.total_cents)}, el total de la factura.`}>
        {(id) => <MoneyInput id={id} value={amount} onChange={(e) => setAmount(e.target.value)} />}
      </Field>
      <Field label="Motivo">{(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={90} placeholder={credit ? "Ej.: Devolución de productos" : "Ej.: Diferencia de precio"} />}</Field>
      <Field label="Concepto (opcional)" hint="Vacío: se reparte entre los mismos productos de la factura.">
        {(id) => <Input id={id} value={concept} onChange={(e) => setConcept(e.target.value)} maxLength={150} />}
      </Field>
      {concept.trim() && <Field label="ITBIS del concepto">{(id) => <ItbisSelect id={id} value={indicator} onChange={setIndicator} />}</Field>}
    </FormDialog>
  );
}

function VoidReceiptDialog({ receipt, onClose, onDone }: ActionProps) {
  const [code, setCode] = useState<VoidCode>("04");
  const [reason, setReason] = useState("");
  return (
    <FormDialog
      title={`Anular ${receipt.ncf}`}
      submitLabel="Anular"
      danger
      onClose={onClose}
      onSubmit={async () => {
        if (!reason.trim()) throw new Error("Escribe el motivo de la anulación.");
        const d = await api<{ note_ncf: string | null }>(`/api/fiscal/receipts/${receipt.id}/void`, { body: { void_code: code, void_reason: reason.trim() } });
        await onDone(d.note_ncf ? `La DGII ya lo tenía: se emitió la nota de crédito ${d.note_ncf}` : "Comprobante anulado");
      }}
    >
      <p className="text-sm text-pos-slate">
        {receipt.series === "B" ? "Queda anulado y sale en el 608 de este mes." : "Si la DGII ya lo recibió, se emite una nota de crédito por el total. Si nunca salió, se anula su número."}
      </p>
      <Field label="Motivo para la DGII">{(id) => <VoidCodeSelect id={id} value={code} onChange={setCode} />}</Field>
      <Field label="Explicación">{(id) => <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} />}</Field>
    </FormDialog>
  );
}

function WithheldDialog({ receipt, onClose, onDone }: ActionProps) {
  const text = (cents: number) => (cents > 0 ? (cents / 100).toFixed(2) : "");
  const [itbis, setItbis] = useState(text(receipt.itbis_withheld_cents));
  const [isr, setIsr] = useState(text(receipt.isr_withheld_cents));
  const [date, setDate] = useState(receipt.withheld_on ?? businessDateToday());
  return (
    <FormDialog
      title="Retención del cliente"
      submitLabel="Guardar"
      onClose={onClose}
      onSubmit={async () => {
        await api(`/api/fiscal/receipts/${receipt.id}`, {
          method: "PATCH",
          body: { itbis_withheld_cents: centsOf(itbis, "ITBIS retenido"), isr_withheld_cents: centsOf(isr, "ISR retenido"), withheld_on: date || null },
        });
        await onDone("Retención guardada");
      }}
    >
      <p className="text-sm text-pos-slate">Lo que el cliente te descontó al pagar. Va en el 607 y se resta en el IT-1.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="ITBIS retenido">{(id) => <MoneyInput id={id} value={itbis} onChange={(e) => setItbis(e.target.value)} />}</Field>
        <Field label="ISR retenido">{(id) => <MoneyInput id={id} value={isr} onChange={(e) => setIsr(e.target.value)} />}</Field>
      </div>
      <Field label="Fecha de la retención">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
    </FormDialog>
  );
}

function ReissueDialog({ receipt, onClose, onDone }: ActionProps) {
  const [party, setParty] = useState<Party>({ tax_id: receipt.party_tax_id ?? "", name: receipt.party_name ?? "" });
  return (
    <FormDialog
      title="Volver a emitir"
      submitLabel="Emitir de nuevo"
      onClose={onClose}
      onSubmit={async () => {
        const d = await api<{ ncf: string }>(`/api/fiscal/receipts/${receipt.id}/reissue`, { body: party.tax_id.trim() ? { tax_id: party.tax_id.trim(), name: party.name.trim() || null } : {} });
        await onDone(`Emitido de nuevo: ${d.ncf}`);
      }}
    >
      <p className="text-sm text-pos-slate">La DGII rechazó el {receipt.ncf}. Sale uno nuevo con otro número y los mismos montos. Corrige aquí los datos del cliente si ese fue el problema.</p>
      <PartyFields value={party} onChange={setParty} required={receipt.kind !== "CONSUMO"} who={isPurchaseKind(receipt.kind) ? "del proveedor" : "del cliente"} />
    </FormDialog>
  );
}

// ---------- Factura fuera de la caja ----------

const INVOICE_PAYMENTS: PaymentKey[] = ["credit", "transfer", "card", "gift", "barter", "other_forms"];

function InvoiceDialog({ onClose, onDone }: { onClose: () => void; onDone: (r: { id: string; ncf: string }) => Promise<void> }) {
  const [kind, setKind] = useState<SaleKind>("CREDITO_FISCAL");
  const [party, setParty] = useState<Party>({ tax_id: "", name: "" });
  const [method, setMethod] = useState<PaymentKey>("credit");
  const [dueOn, setDueOn] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([newLine()]);
  let total = 0;
  try {
    total = readLines(lines).reduce((s, l) => s + Math.round(l.unit_price_cents * l.quantity), 0);
  } catch {
    // Faltan datos en alguna línea: todavía no hay total.
  }
  return (
    <FormDialog
      size="lg"
      title="Nueva factura"
      submitLabel="Emitir factura"
      onClose={onClose}
      onSubmit={async () => {
        await onDone(
          await api("/api/fiscal/receipts", {
            body: { kind, tax_id: party.tax_id.trim() || null, name: party.name.trim() || null, payment_method: method, due_on: method === "credit" ? dueOn || null : null, lines: readLines(lines) },
          }),
        );
      }}
    >
      <p className="text-sm text-pos-slate">Para facturas a crédito o que no pasan por la caja. Las ventas en efectivo se cobran en Venta.</p>
      <Field label="Tipo de comprobante">
        {(id) => (
          <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as SaleKind)}>
            {SALE_KINDS.map((k) => (
              <option key={k} value={k}>
                {RECEIPT_KINDS[k].label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <PartyFields value={party} onChange={setParty} required={kind !== "CONSUMO"} />
      </div>
      {kind === "REGIMENES_ESPECIALES" && <Alert>El cliente debe estar guardado como «{CUSTOMER_TYPES.REGIMEN_ESPECIAL.label}» en Configuración. Se le factura sin ITBIS.</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Forma de pago">
          {(id) => (
            <Select id={id} value={method} onChange={(e) => setMethod(e.target.value as PaymentKey)}>
              {INVOICE_PAYMENTS.map((k) => (
                <option key={k} value={k}>
                  {PAYMENT_LABELS[k]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {method === "credit" && <Field label="Fecha límite de pago">{(id) => <Input id={id} type="date" min={businessDateToday()} value={dueOn} onChange={(e) => setDueOn(e.target.value)} />}</Field>}
      </div>
      <LinesEditor lines={lines} onChange={setLines} priceLabel="Precio con ITBIS" />
      {total > 0 && <Rows rows={[{ label: "Total con ITBIS", cents: total, strong: true }]} />}
    </FormDialog>
  );
}
