"use client";

import { Printer } from "lucide-react";
import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { isLargeConsumerSale } from "@/lib/fiscal/rules";
import { exemptUnitPrice, type Indicator } from "@/lib/fiscal/tax";
import { type FiscalMode, RECEIPT_KINDS, SALE_KINDS, type SaleKind } from "@/lib/fiscal/types";
import { type Party, PartyFields } from "./impuestos/shared";
import { Alert, Field, Select } from "./ui";

/** Lo que VENTA y PEDIDOS necesitan saber de la facturación fiscal. */
export type SaleFiscalInfo = { fiscal_mode: FiscalMode; auto_issue: boolean; contingency_source: string | null };

/** `available`: la base ya tiene lo fiscal. `info`: null si el negocio no lo ha activado, y entonces todo queda como siempre. */
export function useSaleFiscal() {
  const [state, setState] = useState<{ available: boolean; info: SaleFiscalInfo | null }>({ available: false, info: null });
  useEffect(() => {
    api<{ available: boolean; profile: SaleFiscalInfo | null }>("/api/fiscal/profile")
      .then((d) => setState({ available: d.available, info: d.profile }))
      .catch(() => {});
  }, []);
  return state;
}

type Customer = { customer_type: string; itbis_exempt: boolean };
/** Comprobante elegido para una venta. kind "" = lo normal del negocio: ninguno, o consumo si siempre da comprobante. */
export type ReceiptChoice = { kind: SaleKind | ""; party: Party; /** Cliente guardado con ese RNC. */ customer: Customer | null };
export const NO_RECEIPT: ReceiptChoice = { kind: "", party: { tax_id: "", name: "" }, customer: null };

/** Compra sin ITBIS: lo decide el tipo de cliente que guardó un administrador, igual que en el servidor. */
export const isExempt = ({ kind, customer }: ReceiptChoice) =>
  (kind === "REGIMENES_ESPECIALES" && customer?.customer_type === "REGIMEN_ESPECIAL") || (kind === "GUBERNAMENTAL" && customer?.customer_type === "GUBERNAMENTAL" && customer.itbis_exempt);

export type IssuedReceipt = { id: string; ncf: string; is_contingency: boolean };

const needsParty = (choice: ReceiptChoice, totalCents: number) =>
  choice.kind === "CONSUMO" ? isLargeConsumerSale(totalCents) : choice.kind !== "";

/** Lo que falta para poder emitir, o null. */
export function receiptProblem(choice: ReceiptChoice, totalCents: number): string | null {
  if (needsParty(choice, totalCents) && !(choice.party.tax_id.trim() && choice.party.name.trim())) return "Escribe el RNC o la cédula y el nombre del cliente para el comprobante.";
  if (choice.kind === "REGIMENES_ESPECIALES" && choice.customer?.customer_type !== "REGIMEN_ESPECIAL") {
    return "Ese cliente no está registrado como régimen especial. Un administrador lo agrega en Impuestos → Configuración.";
  }
  return null;
}

/** El campo `fiscal` de la venta o del pago de un pedido. */
export const receiptBody = (choice: ReceiptChoice) =>
  choice.kind === "" ? undefined : { kind: choice.kind, tax_id: choice.party.tax_id.trim() || null, name: choice.party.name.trim() || null };

/** Precio que paga el cliente: un cliente exento compra sin ITBIS (el servidor hace la misma cuenta). */
export const priceFor = (choice: ReceiptChoice, cents: number, indicator: Indicator) => (isExempt(choice) ? exemptUnitPrice(cents, indicator) : cents);

/** Con "comprobante en todas las ventas", una factura de consumo grande también tiene que pedir los datos del comprador. */
export const effectiveChoice = (info: SaleFiscalInfo | null, choice: ReceiptChoice): ReceiptChoice =>
  info?.auto_issue && choice.kind === "" ? { ...choice, kind: "CONSUMO" } : choice;

export function ReceiptPicker({ info, value, onChange, totalCents }: { info: SaleFiscalInfo; value: ReceiptChoice; onChange: Dispatch<SetStateAction<ReceiptChoice>>; totalCents: number }) {
  const [withData, setWithData] = useState(false);
  const required = needsParty(value, totalCents);
  const showParty = required || (value.kind === "CONSUMO" && (withData || !!value.party.tax_id));
  return (
    <>
      <Field label="Comprobante fiscal">
        {(id) => (
          <Select id={id} value={value.kind} onChange={(e) => onChange((prev) => ({ ...prev, kind: e.target.value as ReceiptChoice["kind"] }))}>
            {!info.auto_issue && <option value="">Sin comprobante</option>}
            {SALE_KINDS.map((k) => (
              <option key={k} value={k}>
                {info.fiscal_mode === "ELECTRONIC" ? `E${RECEIPT_KINDS[k].E}` : `B${RECEIPT_KINDS[k].B}`} · {RECEIPT_KINDS[k].label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {value.kind === "CONSUMO" && !showParty && (
        <button type="button" onClick={() => setWithData(true)} className="-mt-2 self-start text-[0.8125rem] font-semibold text-pos-link underline-offset-2 hover:underline">
          + Agregar RNC o cédula
        </button>
      )}
      {showParty && (
        <PartyFields
          value={value.party}
          onChange={(party) => onChange((prev) => ({ ...prev, party }))}
          onLookup={(found) => onChange((prev) => ({ ...prev, customer: found?.customer ?? null }))}
          required={required}
        />
      )}
      {isExempt(value) && <Alert>Cliente exento: paga los precios sin ITBIS.</Alert>}
      {info.contingency_source && <p className="text-xs text-pos-amber-ink">Sin conexión con la DGII: el comprobante sale en contingencia y se envía después.</p>}
    </>
  );
}

/** Aviso con el número emitido y el enlace para imprimirlo. */
export function IssuedNotice({ receipt }: { receipt: IssuedReceipt }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-pos-ok-soft px-4 py-3 text-sm text-pos-ok-ink">
      <span className="min-w-0">
        Comprobante <span className="font-semibold">{receipt.ncf}</span>
        {receipt.is_contingency && " en contingencia"}
      </span>
      <a href={`/api/fiscal/receipts/${receipt.id}/ticket?print=1`} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 font-semibold underline underline-offset-2">
        <Printer aria-hidden className="h-4 w-4" /> Imprimir
      </a>
    </div>
  );
}
