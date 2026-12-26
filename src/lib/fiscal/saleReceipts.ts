import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import type { Queryable } from "../db";
import { HttpError } from "../http";
import { findCustomer, readParty } from "./customers";
import { issueReceipt, type Party, voidReceipt, type VoidResult } from "./ncfService";
import { type FiscalProfile, getProfile } from "./profile";
import { type Receipt, toReceipt } from "./receipts";
import { allocate, computeTax, type Indicator, lineGross } from "./tax";
import { isSaleKind, NO_PAYMENTS, RECEIPT_KINDS, type SaleKind, type VoidCode } from "./types";

export type SaleFiscal = {
  profile: FiscalProfile;
  kind: SaleKind;
  party: Party;
  /** Cliente exento: se le cobra el precio sin ITBIS. */
  exempt: boolean;
};

/**
 * Qué comprobante lleva una venta. `raw` es { kind, tax_id, name } o nada; sin pedirlo, sale uno de consumo solo si el
 * negocio activó "comprobante en todas las ventas". null = la venta va sin comprobante, como siempre.
 */
export async function resolveSaleFiscal(conn: Queryable, businessId: string, raw: unknown): Promise<SaleFiscal | null> {
  const profile = await getProfile(conn, businessId);
  if (raw === undefined || raw === null) {
    return profile?.auto_issue ? { profile, kind: "CONSUMO", party: { tax_id: null, name: null, type: null }, exempt: false } : null;
  }
  if (!profile) throw new HttpError(409, "La facturación fiscal no está activa en este negocio.");
  const request = raw as Record<string, unknown>;
  if (!isSaleKind(request.kind)) throw new HttpError(400, "Elige el tipo de comprobante.");
  const kind = request.kind;
  const party = await readParty(conn, businessId, request.tax_id, request.name);
  const customer = party.tax_id ? await findCustomer(conn, businessId, party.tax_id) : null;
  // La exención depende del cliente registrado por un administrador, no de lo que marque la caja.
  if (kind === "REGIMENES_ESPECIALES" && customer?.customer_type !== "REGIMEN_ESPECIAL") {
    throw new HttpError(409, "Ese cliente no está registrado como régimen especial. Un administrador debe agregarlo en Impuestos → Configuración.");
  }
  const exempt = kind === "REGIMENES_ESPECIALES" || (kind === "GUBERNAMENTAL" && customer?.customer_type === "GUBERNAMENTAL" && customer.itbis_exempt);
  return { profile, kind, party, exempt };
}

export type SaleLine = { item_name: string; unit_price_cents: number; quantity: number; billing_indicator: Indicator };

/** Emite el comprobante de una venta ya registrada, en la misma transacción. Los precios de Ordina incluyen el ITBIS. */
export async function issueForSale(
  conn: Queryable,
  fiscal: SaleFiscal,
  sale: { id: string; shift_id: string; lines: SaleLine[]; discount_cents: number; cash_cents: number; transfer_cents: number; card_cents: number; created_by: string },
): Promise<Receipt> {
  const discounts = allocate(sale.discount_cents, sale.lines.map(lineGross));
  const tax = computeTax(
    sale.lines.map((l, i) => ({
      item_name: l.item_name,
      is_service: false,
      billing_indicator: fiscal.exempt ? 4 : l.billing_indicator,
      quantity: l.quantity,
      unit_price_cents: l.unit_price_cents,
      discount_cents: discounts[i],
    })),
    true,
  );
  return issueReceipt(conn, fiscal.profile, {
    kind: fiscal.kind,
    party: fiscal.party,
    ...tax,
    prices_include_itbis: true,
    payments: { ...NO_PAYMENTS, cash: sale.cash_cents, card: sale.card_cents, transfer: sale.transfer_cents - sale.card_cents },
    shift_id: sale.shift_id,
    sale_id: sale.id,
    created_by: sale.created_by,
  });
}

/** El comprobante vigente de una venta, bloqueado; null si no tiene. */
async function receiptOfSale(conn: Queryable, businessId: string, saleId: string): Promise<Receipt | null> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT * FROM fiscal_receipts WHERE business_id = ? AND sale_id = ? AND status = 'ISSUED' ORDER BY issued_at DESC LIMIT 1 FOR UPDATE`,
    [businessId, saleId],
  );
  return rows[0] ? toReceipt(rows[0]) : null;
}

/** Al anular una venta, anula también su comprobante (o emite la nota de crédito si la DGII ya lo tiene). */
export async function voidForSale(conn: Queryable, businessId: string, saleId: string, input: { code: VoidCode; reason: string; created_by: string }): Promise<VoidResult | null> {
  const profile = await getProfile(conn, businessId);
  if (!profile) return null;
  const receipt = await receiptOfSale(conn, businessId, saleId);
  return receipt ? voidReceipt(conn, profile, receipt.id, input) : null;
}

export type SaleReceiptSummary = { id: string; ncf: string; label: string; dgii_status: Receipt["dgii_status"]; status: Receipt["status"] };

/** Comprobante más reciente de cada venta, para mostrarlo en las listas. */
export async function receiptsBySale(db: Queryable, businessId: string, saleIds: string[]): Promise<Map<string, SaleReceiptSummary>> {
  const out = new Map<string, SaleReceiptSummary>();
  if (saleIds.length === 0) return out;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, sale_id, ncf, kind, status, dgii_status FROM fiscal_receipts WHERE business_id = ? AND sale_id IN (?) ORDER BY issued_at, ncf`,
    [businessId, saleIds],
  );
  for (const r of rows) {
    out.set(r.sale_id, { id: r.id, ncf: r.ncf, label: RECEIPT_KINDS[r.kind as SaleKind].label, status: r.status, dgii_status: r.dgii_status });
  }
  return out;
}

