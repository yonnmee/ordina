import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "../db";
import { parseNcf } from "../dgii";
import { periodRange } from "./dgiiTxtExporter";
import { buildIt1, type It1Adjustments, type It1Report, NO_ADJUSTMENTS } from "./it1ReportService";
import { countRows, type FiscalProfile } from "./profile";
import { listPurchases } from "./purchases";
import { COUNTED_RECEIPTS, toReceipt } from "./receipts";

export async function getAdjustments(db: Queryable, businessId: string, period: string): Promise<It1Adjustments> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT * FROM it1_adjustments WHERE business_id = ? AND period = ?`, [businessId, period]);
  const r = rows[0];
  if (!r) return NO_ADJUSTMENTS;
  return {
    previous_credit_cents: num(r.previous_credit_cents),
    card_withholding_cents: num(r.card_withholding_cents),
    other_payments_cents: num(r.other_payments_cents),
    import_itbis_cents: num(r.import_itbis_cents),
  };
}

export async function saveAdjustments(db: Queryable, businessId: string, period: string, a: It1Adjustments): Promise<void> {
  await db.query(
    `INSERT INTO it1_adjustments (business_id, period, previous_credit_cents, card_withholding_cents, other_payments_cents, import_itbis_cents)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE previous_credit_cents = VALUES(previous_credit_cents), card_withholding_cents = VALUES(card_withholding_cents),
       other_payments_cents = VALUES(other_payments_cents), import_itbis_cents = VALUES(import_itbis_cents)`,
    [businessId, period, a.previous_credit_cents, a.card_withholding_cents, a.other_payments_cents, a.import_itbis_cents],
  );
}

export async function it1Report(db: Queryable, profile: FiscalProfile, period: string): Promise<It1Report & { adjustments: It1Adjustments }> {
  const businessId = profile.business_id;
  const { from, to } = periodRange(period);
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT r.* FROM fiscal_receipts r WHERE r.business_id = ? AND r.issued_on BETWEEN ? AND ? AND r.kind NOT IN ('COMPRAS', 'GASTOS_MENORES') AND ${COUNTED_RECEIPTS}`,
    [businessId, from, to, profile.dgii_environment],
  );
  const purchases = (await listPurchases(db, businessId, period)).map((p) => ({ ...p, is_credit_note: ["04", "34"].includes(parseNcf(p.ncf)?.type ?? "") }));
  const adjustments = await getAdjustments(db, businessId, period);
  const report = buildIt1(period, rows.map(toReceipt), purchases, adjustments);

  // Lo que puede dejar el reporte incompleto.
  const without = await countRows(
    db,
    `SELECT COUNT(*) AS n FROM sales s INNER JOIN shifts sh ON sh.id = s.shift_id
      WHERE s.business_id = ? AND s.status = 'paid' AND sh.business_date BETWEEN ? AND ?
        AND NOT EXISTS (SELECT 1 FROM fiscal_receipts r WHERE r.sale_id = s.id AND r.business_id = s.business_id AND r.status = 'ISSUED')`,
    [businessId, from, to],
  );
  const waiting = await countRows(db, `SELECT COUNT(*) AS n FROM received_ecf WHERE business_id = ? AND approval_status = 'PENDING' AND issued_on BETWEEN ? AND ?`, [
    businessId,
    from,
    to,
  ]);
  const rejected = await countRows(
    db,
    `SELECT COUNT(*) AS n FROM fiscal_receipts WHERE business_id = ? AND issued_on BETWEEN ? AND ? AND status = 'ISSUED' AND dgii_status = 'REJECTED' AND dgii_environment = ?`,
    [businessId, from, to, profile.dgii_environment],
  );
  if (without > 0) report.notes.push(`${without} venta(s) del mes no tienen comprobante fiscal y no están en este reporte.`);
  if (waiting > 0) report.notes.push(`${waiting} comprobante(s) recibido(s) esperan tu aprobación: su ITBIS todavía no se descuenta.`);
  if (rejected > 0) report.notes.push(`${rejected} comprobante(s) rechazado(s) por la DGII no se contaron. Corrígelos y emítelos de nuevo.`);
  if (profile.fiscal_mode === "ELECTRONIC" && profile.dgii_environment !== "Prod") {
    report.notes.push("El negocio está en ambiente de pruebas de la DGII: los comprobantes electrónicos de este reporte no tienen validez fiscal.");
  }
  return { ...report, adjustments };
}
