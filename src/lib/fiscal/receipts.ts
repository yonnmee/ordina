import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "../db";
import { HttpError } from "../http";
import type { TaxedLine, TaxTotals } from "./tax";
import type { DgiiStatus, NcfSeries, Payments, ReceiptKind, VoidCode } from "./types";

export type Receipt = TaxTotals & {
  id: string;
  kind: ReceiptKind;
  series: NcfSeries;
  doc_type: string;
  ncf: string;
  dgii_environment: string;
  sequence_expires_on: string | null;
  issued_on: string;
  issued_at: string;
  shift_id: string | null;
  sale_id: string | null;
  party_tax_id: string | null;
  party_name: string | null;
  modified_receipt_id: string | null;
  modified_ncf: string | null;
  modified_issued_on: string | null;
  modification_code: number | null;
  modification_reason: string | null;
  itbis_refundable: boolean;
  income_type: string;
  payment_term: number;
  due_on: string | null;
  prices_include_itbis: boolean;
  selective_tax_cents: number;
  other_taxes_cents: number;
  tip_cents: number;
  itbis_withheld_cents: number;
  isr_withheld_cents: number;
  withheld_on: string | null;
  payments: Payments;
  status: "ISSUED" | "VOIDED";
  void_code: VoidCode | null;
  void_reason: string | null;
  voided_on: string | null;
  is_contingency: boolean;
  replaces_receipt_id: string | null;
  replaced_by_receipt_id: string | null;
  dgii_status: DgiiStatus;
  dgii_sent_as: "ECF" | "RFCE" | null;
  dgii_track_id: string | null;
  dgii_message: string | null;
  dgii_attempts: number;
  security_code: string | null;
  signed_at: string | null;
};

export type ReceiptLine = TaxedLine & { line_number: number; itbis_withheld_cents: number; isr_withheld_cents: number };

export function toReceipt(r: RowDataPacket): Receipt {
  return {
    id: r.id,
    kind: r.kind,
    series: r.series,
    doc_type: r.doc_type,
    ncf: r.ncf,
    dgii_environment: r.dgii_environment,
    sequence_expires_on: r.sequence_expires_on ?? null,
    issued_on: String(r.issued_on),
    issued_at: (r.issued_at as Date).toISOString(),
    shift_id: r.shift_id ?? null,
    sale_id: r.sale_id ?? null,
    party_tax_id: r.party_tax_id ?? null,
    party_name: r.party_name ?? null,
    modified_receipt_id: r.modified_receipt_id ?? null,
    modified_ncf: r.modified_ncf ?? null,
    modified_issued_on: r.modified_issued_on ?? null,
    modification_code: r.modification_code ?? null,
    modification_reason: r.modification_reason ?? null,
    itbis_refundable: !!r.itbis_refundable,
    income_type: r.income_type,
    payment_term: num(r.payment_term),
    due_on: r.due_on ?? null,
    prices_include_itbis: !!r.prices_include_itbis,
    discount_cents: num(r.discount_cents),
    taxed18_cents: num(r.taxed18_cents),
    taxed16_cents: num(r.taxed16_cents),
    taxed0_cents: num(r.taxed0_cents),
    exempt_cents: num(r.exempt_cents),
    itbis18_cents: num(r.itbis18_cents),
    itbis16_cents: num(r.itbis16_cents),
    selective_tax_cents: num(r.selective_tax_cents),
    other_taxes_cents: num(r.other_taxes_cents),
    tip_cents: num(r.tip_cents),
    total_cents: num(r.total_cents),
    itbis_withheld_cents: num(r.itbis_withheld_cents),
    isr_withheld_cents: num(r.isr_withheld_cents),
    withheld_on: r.withheld_on ?? null,
    payments: {
      cash: num(r.cash_cents),
      transfer: num(r.transfer_cents),
      card: num(r.card_cents),
      credit: num(r.credit_cents),
      gift: num(r.gift_cents),
      barter: num(r.barter_cents),
      other_forms: num(r.other_forms_cents),
    },
    status: r.status,
    void_code: r.void_code ?? null,
    void_reason: r.void_reason ?? null,
    voided_on: r.voided_on ?? null,
    is_contingency: !!r.is_contingency,
    replaces_receipt_id: r.replaces_receipt_id ?? null,
    replaced_by_receipt_id: r.replaced_by_receipt_id ?? null,
    dgii_status: r.dgii_status,
    dgii_sent_as: r.dgii_sent_as ?? null,
    dgii_track_id: r.dgii_track_id ?? null,
    dgii_message: r.dgii_message ?? null,
    dgii_attempts: num(r.dgii_attempts),
    security_code: r.security_code ?? null,
    signed_at: r.signed_at ?? null,
  };
}

export async function findReceipt(db: Queryable, businessId: string, id: string, { forUpdate = false } = {}): Promise<Receipt | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT * FROM fiscal_receipts WHERE id = ? AND business_id = ?${forUpdate ? " FOR UPDATE" : ""}`,
    [id, businessId],
  );
  return rows[0] ? toReceipt(rows[0]) : null;
}

export async function getReceipt(db: Queryable, businessId: string, id: string, options: { forUpdate?: boolean } = {}): Promise<Receipt> {
  const receipt = await findReceipt(db, businessId, id, options);
  if (!receipt) throw new HttpError(404, "Comprobante no encontrado.");
  return receipt;
}

export async function getReceiptLines(db: Queryable, businessId: string, receiptId: string): Promise<ReceiptLine[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT * FROM fiscal_receipt_lines WHERE receipt_id = ? AND business_id = ? ORDER BY line_number`,
    [receiptId, businessId],
  );
  return rows.map((r) => ({
    line_number: num(r.line_number),
    item_name: r.item_name,
    is_service: !!r.is_service,
    billing_indicator: num(r.billing_indicator) as ReceiptLine["billing_indicator"],
    quantity: num(r.quantity),
    unit_price_cents: num(r.unit_price_cents),
    discount_cents: num(r.discount_cents),
    amount_cents: num(r.amount_cents),
    base_cents: num(r.base_cents),
    itbis_cents: num(r.itbis_cents),
    itbis_withheld_cents: num(r.itbis_withheld_cents),
    isr_withheld_cents: num(r.isr_withheld_cents),
  }));
}

export const receiptItbis = (r: Pick<Receipt, "itbis18_cents" | "itbis16_cents">) => r.itbis18_cents + r.itbis16_cents;
export const receiptBase = (r: Pick<Receipt, "taxed18_cents" | "taxed16_cents" | "taxed0_cents" | "exempt_cents">) =>
  r.taxed18_cents + r.taxed16_cents + r.taxed0_cents + r.exempt_cents;

/**
 * Qué comprobantes cuentan en los reportes: los de serie B y los electrónicos del ambiente actual, sin anulados, sin
 * rechazados por la DGII y sin los e-CF que solo reemplazan a uno de contingencia (ya se contó el original).
 */
export const COUNTED_RECEIPTS = `r.status = 'ISSUED' AND r.dgii_status <> 'REJECTED' AND r.replaces_receipt_id IS NULL AND r.dgii_environment IN ('', ?)`;
