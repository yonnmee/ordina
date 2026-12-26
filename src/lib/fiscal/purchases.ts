import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { isDuplicateKey, num, type Queryable } from "../db";
import {
  ISR_RETENTION_TYPES,
  type IsrRetentionType,
  parseNcf,
  PURCHASE_PAYMENT_FORMS,
  PURCHASE_TYPES,
  type PurchasePaymentForm,
  type PurchaseType,
} from "../dgii";
import { HttpError, text } from "../http";
import { isCents } from "../money";
import { businessDateToday } from "../time";
import { readParty } from "./customers";
import { type PurchaseRecord, row606 } from "./dgiiTxtExporter";
import { issueReceipt, resolveTaxId } from "./ncfService";
import type { FiscalProfile } from "./profile";
import type { Receipt } from "./receipts";
import { allocate, computeTax, isIndicator, type LineInput } from "./tax";
import { isPurchaseKind, NO_PAYMENTS, type PaymentKey } from "./types";

export type SupplierDocument = PurchaseRecord & {
  id: string;
  source: "MANUAL" | "SELF_ISSUED" | "RECEIVED_ECF";
  receipt_id: string | null;
  period: string;
  supplier_name: string | null;
};

const AMOUNTS = [
  "services_cents",
  "goods_cents",
  "itbis_cents",
  "itbis_withheld_cents",
  "itbis_proportional_cents",
  "itbis_to_cost_cents",
  "isr_withheld_cents",
  "selective_tax_cents",
  "other_taxes_cents",
  "tip_cents",
] as const;

export function toPurchase(r: RowDataPacket): SupplierDocument {
  return {
    id: r.id,
    source: r.source,
    receipt_id: r.receipt_id ?? null,
    period: r.period,
    supplier_id: r.supplier_tax_id,
    supplier_name: r.supplier_name ?? null,
    purchase_type: num(r.purchase_type) as PurchaseType,
    ncf: r.ncf,
    modified_ncf: r.modified_ncf ?? null,
    invoice_date: r.invoice_date,
    payment_date: r.payment_date ?? null,
    services_cents: num(r.services_cents),
    goods_cents: num(r.goods_cents),
    itbis_cents: num(r.itbis_cents),
    itbis_withheld_cents: num(r.itbis_withheld_cents),
    itbis_proportional_cents: num(r.itbis_proportional_cents),
    itbis_to_cost_cents: num(r.itbis_to_cost_cents),
    isr_retention_type: r.isr_retention_type === null ? null : (num(r.isr_retention_type) as IsrRetentionType),
    isr_withheld_cents: num(r.isr_withheld_cents),
    selective_tax_cents: num(r.selective_tax_cents),
    other_taxes_cents: num(r.other_taxes_cents),
    tip_cents: num(r.tip_cents),
    payment_form: num(r.payment_form) as PurchasePaymentForm,
  };
}

export async function listPurchases(db: Queryable, businessId: string, period: string): Promise<SupplierDocument[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT * FROM supplier_documents WHERE business_id = ? AND period = ? AND status = 'ACTIVE' ORDER BY invoice_date, ncf`,
    [businessId, period],
  );
  return rows.map(toPurchase);
}

export function isoDate(value: unknown, field: string, { required = true } = {}): string | null {
  const s = text(value, field, { max: 10, required });
  if (s === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)) || new Date(s).toISOString().slice(0, 10) !== s) throw new HttpError(400, `${field} no es una fecha válida.`);
  return s;
}

const catalogCode = <T extends number>(catalog: Record<T, string>, value: unknown, message: string): T => {
  if (typeof value !== "number" || !Object.hasOwn(catalog, value)) throw new HttpError(400, message);
  return value as T;
};
/** Lo que se clasifica a mano en toda compra: tipo de gasto, forma de pago, fecha de pago y retenciones. */
export function readClassification(body: Record<string, unknown>) {
  const amount = (key: string, field: string) => {
    const v = body[key] ?? 0;
    if (!isCents(v)) throw new HttpError(400, `${field} no es válido.`);
    return v;
  };
  return {
    purchase_type: catalogCode(PURCHASE_TYPES, body.purchase_type, "Elige el tipo de compra o gasto."),
    payment_form: catalogCode(PURCHASE_PAYMENT_FORMS, body.payment_form, "Elige la forma de pago."),
    payment_date: isoDate(body.payment_date, "La fecha de pago", { required: false }),
    isr_retention_type: body.isr_retention_type ? catalogCode(ISR_RETENTION_TYPES, body.isr_retention_type, "Tipo de retención de ISR no válido.") : null,
    itbis_withheld_cents: amount("itbis_withheld_cents", "El ITBIS retenido"),
    isr_withheld_cents: amount("isr_withheld_cents", "La retención de ISR"),
    itbis_to_cost_cents: amount("itbis_to_cost_cents", "El ITBIS llevado al costo"),
    itbis_proportional_cents: amount("itbis_proportional_cents", "El ITBIS sujeto a proporcionalidad"),
  };
}

type Links = { source: SupplierDocument["source"]; receipt_id?: string | null; received_ecf_id?: string | null; expense_id?: string | null };

/** Guarda una compra ya validada. Usa las mismas reglas del 606: si no cabe en el archivo, no se guarda. */
export async function insertPurchase(conn: Queryable, businessId: string, p: PurchaseRecord & { supplier_name: string | null }, links: Links): Promise<string> {
  try {
    row606(p);
  } catch (error) {
    throw new HttpError(400, (error as Error).message);
  }
  const id = crypto.randomUUID();
  const row: Record<string, unknown> = {
    id,
    business_id: businessId,
    source: links.source,
    receipt_id: links.receipt_id ?? null,
    received_ecf_id: links.received_ecf_id ?? null,
    expense_id: links.expense_id ?? null,
    // El 606 se arma con el mes de la fecha del comprobante.
    period: p.invoice_date.slice(0, 7).replace("-", ""),
    supplier_tax_id: p.supplier_id,
    supplier_name: p.supplier_name,
    purchase_type: p.purchase_type,
    ncf: p.ncf.toUpperCase(),
    modified_ncf: p.modified_ncf?.toUpperCase() ?? null,
    invoice_date: p.invoice_date,
    payment_date: p.payment_date,
    ...Object.fromEntries(AMOUNTS.map((k) => [k, p[k]])),
    isr_retention_type: p.isr_retention_type,
    payment_form: p.payment_form,
  };
  const names = Object.keys(row);
  try {
    await conn.query(`INSERT INTO supplier_documents (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`, Object.values(row));
  } catch (error) {
    if (isDuplicateKey(error, "uq_supplier_documents_ncf")) throw new HttpError(409, `El comprobante ${p.ncf} de ese proveedor ya está registrado.`);
    throw error;
  }
  return id;
}

/** Registra a mano el comprobante que entregó un proveedor. */
export async function registerPurchase(conn: Queryable, businessId: string, body: Record<string, unknown>): Promise<string> {
  const supplier = await resolveTaxId(conn, businessId, text(body.supplier_id, "el RNC o la cédula del proveedor", { max: 20 })!);
  const invoiceDate = isoDate(body.invoice_date, "La fecha del comprobante")!;
  if (invoiceDate > businessDateToday()) throw new HttpError(400, "La fecha del comprobante es futura.");
  const amounts = Object.fromEntries(
    AMOUNTS.map((k) => {
      const v = body[k] ?? 0;
      if (!isCents(v)) throw new HttpError(400, "Uno de los montos no es válido.");
      return [k, v];
    }),
  ) as Record<(typeof AMOUNTS)[number], number>;
  const type = parseNcf(text(body.ncf, "el NCF", { max: 19 })!)?.type;
  if (type === "11" || type === "13" || type === "41" || type === "43") {
    throw new HttpError(400, "Los comprobantes de Compras y Gastos Menores los emite tu negocio: usa «Emitir comprobante de compra».");
  }
  return insertPurchase(
    conn,
    businessId,
    {
      ...amounts,
      ...readClassification(body),
      supplier_id: supplier.id,
      supplier_name: text(body.supplier_name, "el nombre del proveedor", { max: 150, required: false }),
      ncf: text(body.ncf, "el NCF", { max: 19 })!.toUpperCase(),
      modified_ncf: text(body.modified_ncf, "el NCF modificado", { max: 19, required: false }),
      invoice_date: invoiceDate,
    },
    { source: "MANUAL" },
  );
}

export async function voidPurchase(conn: Queryable, businessId: string, id: string): Promise<void> {
  const [rows] = await conn.query<RowDataPacket[]>(`SELECT source, status FROM supplier_documents WHERE id = ? AND business_id = ? FOR UPDATE`, [id, businessId]);
  if (!rows[0] || rows[0].status === "VOIDED") throw new HttpError(404, "Compra no encontrada.");
  if (rows[0].source === "SELF_ISSUED") throw new HttpError(409, "Este comprobante lo emitió tu negocio: anúlalo en la lista de comprobantes.");
  await conn.query(`UPDATE supplier_documents SET status = 'VOIDED' WHERE id = ?`, [id]);
}

/** Forma de pago del 606 → forma de pago del comprobante. */
const PAYMENT_KEY: Record<PurchasePaymentForm, PaymentKey> = { 1: "cash", 2: "transfer", 3: "card", 4: "credit", 5: "barter", 6: "other_forms", 7: "other_forms" };

function percent(value: unknown, field: string): number {
  const v = value ?? 0;
  if (typeof v !== "number" || !(v >= 0 && v <= 100)) throw new HttpError(400, `${field} debe ser un porcentaje de 0 a 100.`);
  return v;
}

/**
 * Emite un comprobante de Compras (11/41, proveedor informal, con retenciones) o de Gastos Menores (13/43), y lo deja
 * registrado para el 606. Los precios van SIN ITBIS. Los porcentajes de retención los pone el negocio con su contador.
 */
export async function issuePurchaseReceipt(conn: Queryable, profile: FiscalProfile, body: Record<string, unknown>, createdBy: string): Promise<Receipt> {
  const kind = body.kind;
  if (!isPurchaseKind(kind)) throw new HttpError(400, "Elige Compras o Gastos Menores.");
  if (!Array.isArray(body.lines) || body.lines.length === 0 || body.lines.length > 100) throw new HttpError(400, "Agrega al menos una línea (máximo 100).");
  const lines: LineInput[] = (body.lines as Record<string, unknown>[]).map((l) => {
    const quantity = l.quantity ?? 1;
    if (typeof quantity !== "number" || !(quantity > 0 && quantity <= 1_000_000) || Math.abs(quantity * 100 - Math.round(quantity * 100)) > 1e-6) {
      throw new HttpError(400, "Cantidad no válida (hasta 2 decimales).");
    }
    if (!isCents(l.unit_price_cents) || l.unit_price_cents <= 0) throw new HttpError(400, "Escribe el precio de cada línea.");
    const indicator = kind === "GASTOS_MENORES" ? 4 : l.billing_indicator;
    if (!isIndicator(indicator)) throw new HttpError(400, "Elige la tasa de ITBIS de cada línea.");
    return {
      item_name: text(l.item_name, "la descripción", { max: 150 })!,
      is_service: l.is_service === true,
      billing_indicator: indicator,
      quantity,
      unit_price_cents: l.unit_price_cents,
      discount_cents: 0,
    };
  });
  const tax = computeTax(lines, false);
  const c = readClassification({ ...body, itbis_withheld_cents: 0, isr_withheld_cents: 0 });
  const isPurchase = kind === "COMPRAS";
  const party = isPurchase ? await readParty(conn, profile.business_id, body.supplier_id, body.supplier_name) : { tax_id: null, name: null, type: null };
  const itbis = tax.totals.itbis18_cents + tax.totals.itbis16_cents;
  const itbisWithheld = isPurchase ? Math.round((itbis * percent(body.itbis_withheld_percent, "La retención de ITBIS")) / 100) : 0;
  const services = tax.lines.reduce((s, l) => s + (l.is_service ? l.base_cents : 0), 0);
  const goods = tax.lines.reduce((s, l) => s + (l.is_service ? 0 : l.base_cents), 0);
  const isrPercent = isPurchase ? percent(body.isr_withheld_percent, "La retención de ISR") : 0;
  // El e-CF 41 solo admite la retención de ISR en líneas de servicio.
  if (isrPercent > 0 && services === 0) throw new HttpError(400, "La retención de ISR es solo para servicios.");
  const isrWithheld = Math.round((services * isrPercent) / 100);
  const itbisShares = itbisWithheld > 0 ? allocate(itbisWithheld, tax.lines.map((l) => l.itbis_cents)) : tax.lines.map(() => 0);
  const isrShares = isrWithheld > 0 ? allocate(isrWithheld, tax.lines.map((l) => (l.is_service ? l.base_cents : 0))) : tax.lines.map(() => 0);
  const paymentDate = c.payment_date ?? (c.payment_form === 4 ? null : businessDateToday());

  const receipt = await issueReceipt(conn, profile, {
    kind,
    party,
    ...tax,
    prices_include_itbis: false,
    payments: { ...NO_PAYMENTS, [PAYMENT_KEY[c.payment_form]]: tax.totals.total_cents },
    payment_term: c.payment_form === 4 ? 2 : 1,
    withheld: tax.lines.map((_, i) => ({ itbis_cents: itbisShares[i], isr_cents: isrShares[i] })),
    created_by: createdBy,
  });
  await insertPurchase(
    conn,
    profile.business_id,
    {
      ...c,
      supplier_id: party.tax_id ?? profile.rnc,
      supplier_name: party.name ?? profile.legal_name,
      ncf: receipt.ncf,
      modified_ncf: null,
      invoice_date: receipt.issued_on,
      payment_date: paymentDate,
      services_cents: services,
      goods_cents: goods,
      itbis_cents: itbis,
      itbis_withheld_cents: itbisWithheld,
      isr_retention_type: isrWithheld > 0 ? c.isr_retention_type : null,
      isr_withheld_cents: isrWithheld,
      selective_tax_cents: 0,
      other_taxes_cents: 0,
      tip_cents: 0,
    },
    { source: "SELF_ISSUED", receipt_id: receipt.id },
  );
  return receipt;
}
