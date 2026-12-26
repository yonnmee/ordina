"use client";

import { Ban, FilePlus2, Plus } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/client";
import { parseNcf, PURCHASE_TYPES } from "@/lib/dgii";
import type { SupplierDocument } from "@/lib/fiscal/purchases";
import { formatTaxId } from "@/lib/fiscal/tax-id";
import { PURCHASE_KINDS, type PurchaseKind, RECEIPT_KINDS } from "@/lib/fiscal/types";
import { formatRD } from "@/lib/money";
import { businessDateToday } from "@/lib/time";
import { Alert, Badge, Button, Card, CardTitle, Empty, Field, Input, MoneyInput, Segmented, Select } from "../ui";
import {
  centsOf,
  ClassificationFields,
  type DraftLine,
  FormDialog,
  isoToText,
  IsrTypeField,
  LinesEditor,
  newClassification,
  newLine,
  type Party,
  PartyFields,
  readClassification,
  readLines,
  type TabProps,
  useLoad,
} from "./shared";

const SOURCE_LABEL: Record<SupplierDocument["source"], string> = { MANUAL: "Registrada a mano", SELF_ISSUED: "Emitida por el negocio", RECEIVED_ECF: "e-CF recibido" };

/** Compras y gastos con comprobante: los que entregó un proveedor y los que emite el negocio (B11/E41 y B13/E43). */
export function Compras({ period, notify, refreshSetup }: TabProps) {
  const { data, error, reload } = useLoad<{ purchases: SupplierDocument[] }>(`/api/fiscal/purchases?period=${period}`);
  const [dialog, setDialog] = useState<"register" | "issue" | null>(null);
  const [removing, setRemoving] = useState<SupplierDocument | null>(null);
  const done = async (message: string) => {
    setDialog(null);
    setRemoving(null);
    notify(message);
    await Promise.all([reload(), refreshSetup()]);
  };
  return (
    <Card className="min-w-0">
      <CardTitle
        action={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setDialog("issue")}>
              <FilePlus2 aria-hidden /> Emitir comprobante
            </Button>
            <Button size="sm" variant="primary" onClick={() => setDialog("register")}>
              <Plus aria-hidden /> Registrar compra
            </Button>
          </div>
        }
      >
        Compras y gastos con comprobante
      </CardTitle>
      <p className="border-b border-pos-line px-5 py-3 text-[13px] text-pos-slate">
        Con esto se arma el 606 y se descuenta el ITBIS en el IT-1. No cambia la caja: el dinero que sale se sigue anotando en Gastos.
      </p>
      {error ? (
        <div className="p-4">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : !data ? (
        <Empty>Cargando…</Empty>
      ) : data.purchases.length === 0 ? (
        <Empty>No hay compras registradas en este mes.</Empty>
      ) : (
        <ul className="divide-y divide-pos-line">
          {data.purchases.map((p) => (
            <li key={p.id} className="flex items-start gap-3 px-5 py-3.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold">{p.ncf}</span>
                  <Badge>{SOURCE_LABEL[p.source]}</Badge>
                </p>
                <p className="mt-0.5 text-[13px] break-words text-pos-slate">
                  {isoToText(p.invoice_date)} · {p.supplier_name ?? "Proveedor"} · {formatTaxId(p.supplier_id)} · {PURCHASE_TYPES[p.purchase_type]}
                </p>
                <p className="text-[13px] text-pos-slate">
                  ITBIS {formatRD(p.itbis_cents)}
                  {p.itbis_withheld_cents > 0 && ` · Retenido ${formatRD(p.itbis_withheld_cents)}`}
                  {p.isr_withheld_cents > 0 && ` · ISR retenido ${formatRD(p.isr_withheld_cents)}`}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <p className="font-semibold tabular-nums">{formatRD(p.services_cents + p.goods_cents)}</p>
                {p.source !== "SELF_ISSUED" && (
                  <Button size="sm" variant="ghost" className="-mr-3" onClick={() => setRemoving(p)}>
                    <Ban aria-hidden /> Quitar
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {dialog === "register" && <RegisterDialog onClose={() => setDialog(null)} onDone={done} />}
      {dialog === "issue" && <IssueDialog onClose={() => setDialog(null)} onDone={done} />}
      {removing && (
        <FormDialog
          title={`Quitar ${removing.ncf}`}
          submitLabel="Quitar"
          danger
          onClose={() => setRemoving(null)}
          onSubmit={async () => {
            await api(`/api/fiscal/purchases/${removing.id}/void`, { method: "POST" });
            await done("Compra quitada");
          }}
        >
          <p className="text-sm text-pos-slate">Deja de contar en el 606 y en el IT-1. Si ya enviaste el 606 de ese mes, tendrás que rectificarlo.</p>
        </FormDialog>
      )}
    </Card>
  );
}

type DialogProps = { onClose: () => void; onDone: (message: string) => Promise<void> };

function RegisterDialog({ onClose, onDone }: DialogProps) {
  const [party, setParty] = useState<Party>({ tax_id: "", name: "" });
  const [ncf, setNcf] = useState("");
  const [modified, setModified] = useState("");
  const [date, setDate] = useState(businessDateToday());
  const [amounts, setAmounts] = useState({ goods: "", services: "", itbis: "", selective: "", other: "", tip: "" });
  const [classification, setClassification] = useState(newClassification);
  const isNote = ["03", "04", "33", "34"].includes(parseNcf(ncf)?.type ?? "");
  const amount = (label: string, key: keyof typeof amounts) => (
    <Field label={label}>{(id) => <MoneyInput id={id} value={amounts[key]} onChange={(e) => setAmounts({ ...amounts, [key]: e.target.value })} />}</Field>
  );
  return (
    <FormDialog
      size="lg"
      title="Registrar compra"
      submitLabel="Guardar compra"
      onClose={onClose}
      onSubmit={async () => {
        await api("/api/fiscal/purchases", {
          body: {
            ...readClassification(classification),
            supplier_id: party.tax_id,
            supplier_name: party.name.trim() || null,
            ncf: ncf.trim(),
            modified_ncf: isNote ? modified.trim() || null : null,
            invoice_date: date,
            goods_cents: centsOf(amounts.goods, "Bienes"),
            services_cents: centsOf(amounts.services, "Servicios"),
            itbis_cents: centsOf(amounts.itbis, "ITBIS"),
            selective_tax_cents: centsOf(amounts.selective, "Impuesto selectivo"),
            other_taxes_cents: centsOf(amounts.other, "Otros impuestos"),
            tip_cents: centsOf(amounts.tip, "Propina"),
          },
        });
        await onDone("Compra registrada");
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <PartyFields value={party} onChange={setParty} who="del proveedor" />
        <Field label="NCF o e-NCF">{(id) => <Input id={id} autoComplete="off" autoCapitalize="characters" value={ncf} onChange={(e) => setNcf(e.target.value.toUpperCase())} maxLength={13} placeholder="B0100000001" />}</Field>
        <Field label="Fecha del comprobante">{(id) => <Input id={id} type="date" max={businessDateToday()} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        {isNote && <Field label="NCF que modifica">{(id) => <Input id={id} autoComplete="off" value={modified} onChange={(e) => setModified(e.target.value.toUpperCase())} maxLength={19} />}</Field>}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {amount("Bienes, sin ITBIS", "goods")}
        {amount("Servicios, sin ITBIS", "services")}
        {amount("ITBIS facturado", "itbis")}
      </div>
      <details className="rounded-2xl border border-pos-edge px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">Propina y otros impuestos</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          {amount("Propina legal", "tip")}
          {amount("Impuesto selectivo", "selective")}
          {amount("Otros impuestos", "other")}
        </div>
      </details>
      <ClassificationFields value={classification} onChange={setClassification} />
    </FormDialog>
  );
}

function IssueDialog({ onClose, onDone }: DialogProps) {
  const [kind, setKind] = useState<PurchaseKind>("COMPRAS");
  const [party, setParty] = useState<Party>({ tax_id: "", name: "" });
  const [lines, setLines] = useState<DraftLine[]>([newLine()]);
  const [classification, setClassification] = useState(newClassification);
  const [itbisPercent, setItbisPercent] = useState("100");
  const [isrPercent, setIsrPercent] = useState("");
  const isPurchase = kind === "COMPRAS";
  const percent = (text: string, field: string) => {
    const value = Number(text.replace(",", ".") || 0);
    if (!(value >= 0 && value <= 100)) throw new Error(`${field}: escribe un porcentaje de 0 a 100.`);
    return value;
  };
  return (
    <FormDialog
      size="lg"
      title="Emitir comprobante de compra"
      submitLabel="Emitir"
      onClose={onClose}
      onSubmit={async () => {
        const isr = isPurchase ? percent(isrPercent, "Retención de ISR") : 0;
        if (isr > 0 && !classification.isr_retention_type) throw new Error("Elige el tipo de retención de ISR.");
        const d = await api<{ ncf: string }>("/api/fiscal/purchases/receipt", {
          body: {
            ...readClassification({ ...classification, isr_retention_type: isr > 0 ? classification.isr_retention_type : "" }),
            kind,
            supplier_id: isPurchase ? party.tax_id : null,
            supplier_name: isPurchase ? party.name.trim() || null : null,
            itbis_withheld_percent: isPurchase ? percent(itbisPercent, "Retención de ITBIS") : 0,
            isr_withheld_percent: isr,
            lines: readLines(lines),
          },
        });
        await onDone(`Comprobante ${d.ncf} emitido`);
      }}
    >
      <Segmented<PurchaseKind> label="Tipo" value={kind} onChange={setKind} options={PURCHASE_KINDS.map((k) => ({ value: k, label: k === "COMPRAS" ? "Proveedor informal" : RECEIPT_KINDS[k].label }))} />
      <p className="text-sm text-pos-slate">
        {isPurchase ? "Para comprarle a una persona que no emite comprobantes (B11 o E41)." : "Para gastos pequeños del negocio sin factura, como pasajes o parqueos (B13 o E43)."}
      </p>
      {isPurchase && (
        <div className="grid gap-4 sm:grid-cols-2">
          <PartyFields value={party} onChange={setParty} who="del proveedor" />
        </div>
      )}
      <LinesEditor lines={lines} onChange={setLines} priceLabel="Precio sin ITBIS" withItbis={isPurchase} />
      {isPurchase && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Retención de ITBIS (%)" hint="Confirma el porcentaje con tu contador.">
              {(id) => (
                <Select id={id} value={itbisPercent} onChange={(e) => setItbisPercent(e.target.value)}>
                  {["100", "75", "30", "0"].map((p) => (
                    <option key={p} value={p}>
                      {p} %
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Retención de ISR (%)" hint="Solo para servicios.">
              {(id) => <Input id={id} inputMode="decimal" value={isrPercent} onChange={(e) => setIsrPercent(e.target.value)} maxLength={5} placeholder="0" />}
            </Field>
          </div>
          {isrPercent.trim() && <IsrTypeField value={classification.isr_retention_type} onChange={(isr_retention_type) => setClassification({ ...classification, isr_retention_type })} />}
        </>
      )}
      <ClassificationFields value={classification} onChange={setClassification} withholdings={false} />
    </FormDialog>
  );
}
