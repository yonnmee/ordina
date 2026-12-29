import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "../db";
import { HttpError } from "../http";
import { computeShiftTotals, getClosing, getShift } from "../queries";
import type { Shift, ShiftClosing, ShiftTotals } from "../types";
import { getProfile, type FiscalProfile } from "./profile";
import { receiptBase, receiptItbis, type Receipt, toReceipt } from "./receipts";
import { NO_PAYMENTS, PAYMENT_KEYS, type Payments, RECEIPT_KINDS, type ReceiptKind, VOID_CODES } from "./types";
import { sha256Hex } from "./xml-signer";

export type ZKind = {
  type: string;
  kind: ReceiptKind;
  label: string;
  /** Emitidos, con los anulados. */
  issued: number;
  voided: number;
  first_ncf: string;
  last_ncf: string;
  net_cents: number;
  itbis_cents: number;
  total_cents: number;
};
export type ZReport = {
  business: { rnc: string; legal_name: string; trade_name: string | null; address: string };
  test_environment: boolean;
  business_date: string;
  shifts: { id: string; opened_by: string; opened_at: string; closed_by: string | null; closed_at: string | null }[];
  kinds: ZKind[];
  /** Ventas y notas de débito menos notas de crédito, sin compras ni anulados. */
  sales: { count: number; taxed18_cents: number; taxed16_cents: number; exempt_cents: number; itbis18_cents: number; itbis16_cents: number; total_cents: number };
  payments: Payments;
  voids: { ncf: string; total_cents: number; code: string; reason: string }[];
  contingency_count: number;
  pending_dgii_count: number;
  without_receipt: { count: number; total_cents: number };
  cash: {
    opening_cents: number;
    sales_cents: number;
    /** Abonos en efectivo recibidos menos devueltos. Los Z guardados antes de la 016 no lo traen. */
    deposits_cents?: number;
    expenses_cents: number;
    expected_cents: number;
    /** null mientras algún turno siga abierto. */
    counted_cents: number | null;
    difference_cents: number | null;
  };
};
export type StoredZ = { z_number: number; hash: string; previous_hash: string | null; created_at: string; report: ZReport };

const isPurchase = (r: Receipt) => r.kind === "COMPRAS" || r.kind === "GASTOS_MENORES";

/** Calcula el cierre de uno o varios turnos del mismo día. */
async function computeZ(db: Queryable, profile: FiscalProfile, shifts: Shift[], date: string, includeUnassigned: boolean): Promise<ZReport> {
  const businessId = profile.business_id;
  const ids = shifts.map((s) => s.id);
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT * FROM fiscal_receipts WHERE business_id = ? AND dgii_environment IN ('', ?) AND replaces_receipt_id IS NULL
        AND (shift_id IN (?)${includeUnassigned ? " OR (shift_id IS NULL AND issued_on = ?)" : ""}) ORDER BY series, doc_type, ncf`,
    [businessId, profile.dgii_environment, ids.length > 0 ? ids : [""], ...(includeUnassigned ? [date] : [])],
  );
  const receipts = rows.map(toReceipt);
  const counts = (r: Receipt) => r.status === "ISSUED" && r.dgii_status !== "REJECTED";

  const kinds = new Map<string, ZKind>();
  const sales = { count: 0, taxed18_cents: 0, taxed16_cents: 0, exempt_cents: 0, itbis18_cents: 0, itbis16_cents: 0, total_cents: 0 };
  const payments = { ...NO_PAYMENTS };
  for (const r of receipts) {
    const type = `${r.series}${r.doc_type}`;
    const k = kinds.get(type) ?? {
      type,
      kind: r.kind,
      label: RECEIPT_KINDS[r.kind].label,
      issued: 0,
      voided: 0,
      first_ncf: r.ncf,
      last_ncf: r.ncf,
      net_cents: 0,
      itbis_cents: 0,
      total_cents: 0,
    };
    k.issued += 1;
    k.last_ncf = r.ncf;
    if (!counts(r)) k.voided += 1;
    else {
      k.net_cents += receiptBase(r);
      k.itbis_cents += receiptItbis(r);
      k.total_cents += r.total_cents;
      if (!isPurchase(r)) {
        const sign = r.kind === "NOTA_CREDITO" ? -1 : 1;
        sales.count += 1;
        sales.taxed18_cents += sign * r.taxed18_cents;
        sales.taxed16_cents += sign * r.taxed16_cents;
        sales.exempt_cents += sign * (r.exempt_cents + r.taxed0_cents);
        sales.itbis18_cents += sign * r.itbis18_cents;
        sales.itbis16_cents += sign * r.itbis16_cents;
        sales.total_cents += sign * r.total_cents;
        for (const key of PAYMENT_KEYS) payments[key] += sign * r.payments[key];
      }
    }
    kinds.set(type, k);
  }

  const totals: ShiftTotals[] = [];
  const closings: (ShiftClosing | null)[] = [];
  for (const shift of shifts) {
    totals.push(await computeShiftTotals(db, businessId, shift));
    closings.push(await getClosing(db, businessId, shift.id));
  }
  const [bare] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n, SUM(total_cents) AS total FROM sales s WHERE s.business_id = ? AND s.shift_id IN (?) AND s.status = 'paid'
        AND NOT EXISTS (SELECT 1 FROM fiscal_receipts r WHERE r.sale_id = s.id AND r.business_id = s.business_id AND r.status = 'ISSUED')`,
    [businessId, ids.length > 0 ? ids : [""]],
  );
  const sum = (key: keyof ShiftTotals) => totals.reduce((s, t) => s + t[key], 0);
  const allClosed = closings.length > 0 && closings.every(Boolean);
  return {
    business: { rnc: profile.rnc, legal_name: profile.legal_name, trade_name: profile.trade_name, address: profile.fiscal_address },
    test_environment: profile.fiscal_mode === "ELECTRONIC" && profile.dgii_environment !== "Prod",
    business_date: date,
    shifts: shifts.map((s, i) => ({ id: s.id, opened_by: s.opened_by, opened_at: s.opened_at, closed_by: closings[i]?.closed_by ?? null, closed_at: closings[i]?.closed_at ?? null })),
    kinds: [...kinds.values()],
    sales,
    payments,
    voids: receipts
      .filter((r) => !counts(r))
      .map((r) =>
        r.status === "VOIDED"
          ? { ncf: r.ncf, total_cents: r.total_cents, code: r.void_code!, reason: r.void_reason || VOID_CODES[r.void_code!] }
          : { ncf: r.ncf, total_cents: r.total_cents, code: "", reason: "Rechazado por la DGII" },
      ),
    contingency_count: receipts.filter((r) => r.is_contingency).length,
    pending_dgii_count: receipts.filter((r) => r.status === "ISSUED" && ["PENDING", "SENDING", "SENT"].includes(r.dgii_status)).length,
    without_receipt: { count: num(bare[0].n), total_cents: num(bare[0].total) },
    cash: {
      opening_cents: sum("opening_cash_cents"),
      sales_cents: sum("sales_cash_cents"),
      deposits_cents: sum("deposits_cash_cents"),
      expenses_cents: sum("expenses_cash_cents"),
      expected_cents: sum("expected_cash_cents"),
      counted_cents: allClosed ? closings.reduce((s, c) => s + c!.counted_cash_cents, 0) : null,
      difference_cents: allClosed ? closings.reduce((s, c) => s + c!.difference_cents, 0) : null,
    },
  };
}

/**
 * Guarda el reporte Z al cerrar el turno, en la misma transacción. Queda numerado y encadenado: cada uno lleva la huella
 * (SHA-256) del anterior, así un cambio posterior en la base se nota.
 */
export async function storeZ(conn: Queryable, businessId: string, shift: Shift): Promise<void> {
  const profile = await getProfile(conn, businessId, { forUpdate: true });
  if (!profile) return;
  const report = await computeZ(conn, profile, [shift], shift.business_date, false);
  const [last] = await conn.query<RowDataPacket[]>(`SELECT z_number, hash FROM fiscal_z_reports WHERE business_id = ? ORDER BY z_number DESC LIMIT 1`, [businessId]);
  const number = num(last[0]?.z_number) + 1;
  const previous: string | null = last[0]?.hash ?? null;
  const payload = JSON.stringify(report);
  await conn.query(
    `INSERT INTO fiscal_z_reports (id, business_id, shift_id, z_number, business_date, payload, previous_hash, hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [crypto.randomUUID(), businessId, shift.id, number, shift.business_date, payload, previous, sha256Hex(`${number}|${previous ?? ""}|${payload}`)],
  );
}

function toStored(r: RowDataPacket): StoredZ & { is_intact: boolean } {
  return {
    z_number: num(r.z_number),
    hash: r.hash,
    previous_hash: r.previous_hash ?? null,
    created_at: (r.created_at as Date).toISOString(),
    report: JSON.parse(r.payload) as ZReport,
    is_intact: sha256Hex(`${num(r.z_number)}|${r.previous_hash ?? ""}|${r.payload}`) === r.hash,
  };
}

export type ZView = { report: ZReport; stored: { z_number: number; hash: string; is_intact: boolean } | null };

/** Z de un turno: el guardado al cerrar o, si sigue abierto (o cerró antes de activar lo fiscal), una vista previa. */
export async function zByShift(db: Queryable, profile: FiscalProfile, shiftId: string): Promise<ZView> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT * FROM fiscal_z_reports WHERE shift_id = ? AND business_id = ?`, [shiftId, profile.business_id]);
  if (rows[0]) {
    const { report, z_number, hash, is_intact } = toStored(rows[0]);
    return { report, stored: { z_number, hash, is_intact } };
  }
  const shift = await getShift(db, profile.business_id, shiftId);
  if (!shift) throw new HttpError(404, "Turno no encontrado.");
  return { report: await computeZ(db, profile, [shift], shift.business_date, false), stored: null };
}

/** Resumen de todo un día: todos sus turnos y los comprobantes emitidos sin turno abierto. */
export async function zByDate(db: Queryable, profile: FiscalProfile, date: string): Promise<ZView & { z_numbers: number[] }> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT id FROM shifts WHERE business_id = ? AND business_date = ? ORDER BY opened_at`, [profile.business_id, date]);
  const shifts: Shift[] = [];
  for (const r of rows) shifts.push((await getShift(db, profile.business_id, r.id))!);
  const [stored] = await db.query<RowDataPacket[]>(`SELECT z_number FROM fiscal_z_reports WHERE business_id = ? AND business_date = ? ORDER BY z_number`, [
    profile.business_id,
    date,
  ]);
  return { report: await computeZ(db, profile, shifts, date, true), stored: null, z_numbers: stored.map((r) => num(r.z_number)) };
}
