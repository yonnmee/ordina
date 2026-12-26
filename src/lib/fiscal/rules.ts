// Reglas de negocio de los comprobantes. Funciones puras: devuelven el mensaje de error, o null si todo está bien.
import { CONSUMER_INVOICE_THRESHOLD_CENTS } from "../dgii.ts";
import { formatRD } from "../money.ts";
import type { ReceiptKind } from "./types.ts";

/** Días que tiene una nota de crédito para devolver el ITBIS (Reglamento 293-11, arts. 8 y 28). */
export const ITBIS_REFUND_DAYS = 30;

/** Consumo de RD$250,000 o más: exige comprador identificado y, si es electrónica, se envía completa. */
export const isLargeConsumerSale = (totalCents: number) => totalCents >= CONSUMER_INVOICE_THRESHOLD_CENTS;

export function buyerError(kind: ReceiptKind, totalCents: number, taxId: string | null, name: string | null): string | null {
  // Las notas llevan el mismo cliente de la factura, que en consumo puede no tener datos.
  const required = kind === "CREDITO_FISCAL" || kind === "REGIMENES_ESPECIALES" || kind === "GUBERNAMENTAL" || kind === "COMPRAS";
  if (required && !taxId) {
    return kind === "COMPRAS" ? "Escribe la cédula o el RNC del proveedor." : "Este comprobante exige el RNC o la cédula del cliente.";
  }
  if (required && !name) return kind === "COMPRAS" ? "Escribe el nombre del proveedor." : "Escribe el nombre o la razón social del cliente.";
  if (kind === "CONSUMO" && isLargeConsumerSale(totalCents) && !(taxId && name)) {
    return "Una factura de consumo de RD$ 250,000.00 o más exige el nombre y el RNC o la cédula del comprador.";
  }
  return null;
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000);
}

/** ¿La nota de crédito todavía puede devolver el ITBIS? Hasta 30 días calendario después de la factura. */
export function refundsItbis(invoiceDate: string, noteDate: string): boolean {
  return daysBetween(invoiceDate, noteDate) <= ITBIS_REFUND_DAYS;
}

/** Las notas de un mismo tipo, sumadas, no pueden pasar del total de la factura original. */
export function noteAmountError(originalCents: number, alreadyNotedCents: number, noteCents: number): string | null {
  if (!(noteCents > 0)) return "El monto de la nota debe ser mayor que cero.";
  const left = originalCents - alreadyNotedCents;
  if (noteCents <= left) return null;
  return left <= 0
    ? "Esta factura ya tiene notas por todo su monto."
    : `La nota no puede pasar de ${formatRD(left, "RD$")}, lo que queda de la factura original.`;
}
