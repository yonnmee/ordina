import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "../db";
import type { IncomeType } from "../dgii";
import { type ConsumerSummary, export606, export607, export608, type ExportResult, type Format, periodRange, type SaleRecord, type VoidRecord } from "./dgiiTxtExporter";
import type { FiscalProfile } from "./profile";
import { listPurchases } from "./purchases";
import { receiptBase, receiptItbis, toReceipt } from "./receipts";
import { formatNcf } from "./types";

/** Lee el período de la base y arma el 606, 607 o 608. */
export async function buildExport(db: Queryable, profile: FiscalProfile, format: Format, period: string): Promise<ExportResult & { consumer_summary?: ConsumerSummary }> {
  const common = { rnc: profile.rnc, period, mode: profile.fiscal_mode };
  if (format === "606") return export606({ ...common, purchases: await listPurchases(db, profile.business_id, period) });
  if (format === "607") return export607({ ...common, sales: await salesOf(db, profile.business_id, period) });
  return export608({ ...common, voids: await voidsOf(db, profile.business_id, period) });
}

/**
 * Ventas y notas de serie B sin anular. Las de contingencia que ya tienen su e-CF no van: la DGII las recibió por ahí.
 */
async function salesOf(db: Queryable, businessId: string, period: string): Promise<SaleRecord[]> {
  const { from, to } = periodRange(period);
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT * FROM fiscal_receipts WHERE business_id = ? AND issued_on BETWEEN ? AND ? AND series = 'B' AND status = 'ISSUED'
        AND kind NOT IN ('COMPRAS', 'GASTOS_MENORES') AND replaced_by_receipt_id IS NULL ORDER BY issued_on, ncf`,
    [businessId, from, to],
  );
  return rows.map(toReceipt).map((r) => ({
    buyer_id: r.party_tax_id,
    ncf: r.ncf,
    modified_ncf: r.modified_ncf,
    income_type: r.income_type as IncomeType,
    invoice_date: r.issued_on,
    withholding_date: r.withheld_on,
    amount_cents: receiptBase(r),
    itbis_cents: receiptItbis(r),
    itbis_withheld_cents: r.itbis_withheld_cents,
    isr_withheld_cents: r.isr_withheld_cents,
    selective_tax_cents: r.selective_tax_cents,
    other_taxes_cents: r.other_taxes_cents,
    tip_cents: r.tip_cents,
    payments: r.payments,
  }));
}

/** Serie B anulada en el período: comprobantes emitidos y números sin usar (uno por fila). */
async function voidsOf(db: Queryable, businessId: string, period: string): Promise<VoidRecord[]> {
  const { from, to } = periodRange(period);
  const [receipts] = await db.query<RowDataPacket[]>(
    `SELECT ncf, issued_on, void_code FROM fiscal_receipts WHERE business_id = ? AND series = 'B' AND status = 'VOIDED' AND voided_on BETWEEN ? AND ?`,
    [businessId, from, to],
  );
  const [ranges] = await db.query<RowDataPacket[]>(
    `SELECT doc_type, number_from, number_to, voided_on, void_code FROM ncf_range_voids WHERE business_id = ? AND series = 'B' AND voided_on BETWEEN ? AND ?`,
    [businessId, from, to],
  );
  const out: VoidRecord[] = receipts.map((r) => ({ ncf: r.ncf, invoice_date: r.issued_on, void_code: r.void_code }));
  for (const r of ranges) {
    for (let n = num(r.number_from); n <= num(r.number_to); n++) out.push({ ncf: formatNcf("B", r.doc_type, n), invoice_date: r.voided_on, void_code: r.void_code });
  }
  return out.sort((a, b) => (a.ncf < b.ncf ? -1 : 1));
}
