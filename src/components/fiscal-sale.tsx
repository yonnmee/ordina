"use client";

import { Printer } from "lucide-react";
import { type Dispatch, type ReactNode, type SetStateAction, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { isLargeConsumerSale } from "@/lib/fiscal/rules";
import { exemptUnitPrice, type Indicator } from "@/lib/fiscal/tax";
import { type FiscalMode, RECEIPT_KINDS, type SaleKind } from "@/lib/fiscal/types";
import { useBusiness } from "./business-context";
import { type Party, PartyFields } from "./impuestos/shared";
import { Alert, Field, Select } from "./ui";

/** Lo que VENTA y PEDIDOS necesitan saber de la facturación fiscal. */
type SaleProfile = { fiscal_mode: FiscalMode; auto_issue: boolean; contingency_source: string | null };
export type SaleFiscal = {
  /** La base ya tiene lo fiscal. */
  available: boolean;
  /** null si el negocio todavía no completó sus datos fiscales: la opción se ve, pero explica qué falta. */
  info: SaleProfile | null;
  /** Comprobantes con números vigentes. */
  ready: SaleKind[];
};

export function useSaleFiscal(): SaleFiscal {
  const [state, setState] = useState<SaleFiscal>({ available: false, info: null, ready: [] });
  useEffect(() => {
    const load = () =>
      api<{ available: boolean; profile: SaleProfile | null; ready_kinds?: SaleKind[] }>("/api/fiscal/profile")
        .then((d) => setState({ available: d.available, info: d.profile, ready: d.ready_kinds ?? [] }))
        .catch(() => {});
    load();
    // Al volver de completar los datos en Impuestos (otra pestaña), la venta a medias sigue aquí.
    const back = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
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
export function receiptProblem(info: SaleProfile | null, choice: ReceiptChoice, totalCents: number): string | null {
  if (choice.kind !== "" && !info) return "Para emitir factura fiscal faltan los datos fiscales del negocio. Complétalos en Impuestos o quita la factura fiscal.";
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
export const effectiveChoice = (info: SaleProfile | null, choice: ReceiptChoice): ReceiptChoice =>
  info?.auto_issue && choice.kind === "" ? { ...choice, kind: "CONSUMO" } : choice;

/**
 * Factura fiscal en la venta: apagada hasta que el comprador la pide. Al encenderla pide su RNC o cédula y su nombre;
 * el tipo empieza en Crédito Fiscal y se puede cambiar.
 */
export function ReceiptPicker({ fiscal, value, onChange, totalCents }: { fiscal: SaleFiscal; value: ReceiptChoice; onChange: Dispatch<SetStateAction<ReceiptChoice>>; totalCents: number }) {
  const { info, ready } = fiscal;
  const asked = value.kind !== "";
  const effective = effectiveChoice(info, value);
  const required = needsParty(effective, totalCents);
  const code = (k: SaleKind) => (info?.fiscal_mode === "ELECTRONIC" ? `E${RECEIPT_KINDS[k].E}` : `B${RECEIPT_KINDS[k].B}`);
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-pos-edge bg-pos-soft p-3.5">
      <label className="flex cursor-pointer items-center justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-pos-ink">Factura fiscal con RNC</span>
          <span className="block text-xs text-pos-slate">Actívala si el comprador la pide.</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={asked}
          onChange={(e) => onChange(e.target.checked ? { ...NO_RECEIPT, kind: "CREDITO_FISCAL" } : NO_RECEIPT)}
          className="relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-pos-switch transition-colors before:absolute before:top-0.5 before:left-0.5 before:h-6 before:w-6 before:rounded-full before:bg-white before:shadow before:transition-transform checked:bg-pos-brand checked:before:translate-x-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pos-brand"
        />
      </label>
      {asked && !info && <SetupNotice>Faltan los datos fiscales del negocio (RNC, razón social y secuencias de la DGII).</SetupNotice>}
      {info && (asked || required) && (
        <PartyFields
          value={value.party}
          onChange={(party) => onChange((prev) => ({ ...prev, party }))}
          onLookup={(found) => onChange((prev) => ({ ...prev, customer: found?.customer ?? null }))}
          required={required}
          who="del comprador"
        />
      )}
      {info && asked && (
        <Field label="Tipo de comprobante">
          {(id) => (
            <Select id={id} value={value.kind} onChange={(e) => onChange((prev) => ({ ...prev, kind: e.target.value as SaleKind }))}>
              {RECEIPT_ORDER.map((k) => (
                <option key={k} value={k}>
                  {code(k)} · {RECEIPT_KINDS[k].label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {info && effective.kind !== "" && !ready.includes(effective.kind) && (
        <SetupNotice>
          No hay números vigentes de {code(effective.kind)} ({RECEIPT_KINDS[effective.kind].label}). Falta cargar la secuencia que autorizó la DGII.
        </SetupNotice>
      )}
      {isExempt(value) && <Alert>Cliente exento: paga los precios sin ITBIS.</Alert>}
      {info?.contingency_source && effective.kind !== "" && <p className="text-xs text-pos-amber-ink">Sin conexión con la DGII: el comprobante sale en contingencia y se envía después.</p>}
    </div>
  );
}

/** Lo que un comprador suele pedir va primero. */
const RECEIPT_ORDER: SaleKind[] = ["CREDITO_FISCAL", "GUBERNAMENTAL", "REGIMENES_ESPECIALES", "CONSUMO"];

/** Qué falta para poder emitir y dónde se completa. Abre otra pestaña para no perder la venta. */
function SetupNotice({ children }: { children: ReactNode }) {
  const { canManage } = useBusiness();
  return (
    <div role="status" className="rounded-xl bg-pos-amber-soft px-3.5 py-3 text-[13px] text-pos-amber-ink">
      <p>{children}</p>
      {canManage ? (
        <a href="/impuestos#configuracion" target="_blank" rel="noopener" className="mt-1 inline-block font-semibold underline underline-offset-2">
          Completar en Impuestos
        </a>
      ) : (
        <p className="mt-1 font-semibold">Pídele al dueño o a un administrador que lo complete en Impuestos.</p>
      )}
    </div>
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
