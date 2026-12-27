import "server-only";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { isDuplicateKey, num, type Queryable } from "../db";
import { HttpError } from "../http";
import { businessDateToday } from "../time";
import { signReceipt } from "./ecfService";
import { type Certificate, type FiscalProfile, getCertificate, startContingency } from "./profile";
import { findReceipt, getReceipt, getReceiptLines, type Receipt, receiptBase } from "./receipts";
import { buyerError, daysBetween, noteAmountError, refundsItbis } from "./rules";
import { allocate, computeTax, type Indicator, type LineInput, type TaxedLine, type TaxTotals } from "./tax";
import { parseTaxId, type TaxId } from "./tax-id";
import {
  formatNcf,
  isPurchaseKind,
  isSaleKind,
  kindOf,
  MODIFICATION,
  type NcfSeries,
  needsExpiry,
  PAYMENT_KEYS,
  type Payments,
  paymentsTotal,
  RECEIPT_KINDS,
  type ReceiptKind,
  SALE_KINDS,
  type SaleKind,
  type VoidCode,
} from "./types";

// ---------- Secuencias ----------

export type SequenceState = "OK" | "LOW" | "EXPIRING" | "EXPIRED" | "EXHAUSTED" | "INACTIVE";
export type Sequence = {
  id: string;
  series: NcfSeries;
  doc_type: string;
  kind: ReceiptKind | null;
  dgii_environment: string;
  range_from: number;
  range_to: number;
  next_number: number;
  expires_on: string | null;
  alert_threshold: number;
  is_active: boolean;
  remaining: number;
  next_ncf: string | null;
  state: SequenceState;
};

/** Días antes del vencimiento en que se avisa. */
const EXPIRY_WARNING_DAYS = 30;

function toSequence(r: RowDataPacket, today: string): Sequence {
  const next = num(r.next_number);
  const remaining = num(r.range_to) - next + 1;
  const expires: string | null = r.expires_on ?? null;
  const daysLeft = expires ? daysBetween(today, expires) : Infinity;
  const state: SequenceState = !r.is_active
    ? "INACTIVE"
    : remaining <= 0
      ? "EXHAUSTED"
      : daysLeft < 0
        ? "EXPIRED"
        : remaining <= num(r.alert_threshold)
          ? "LOW"
          : daysLeft <= EXPIRY_WARNING_DAYS
            ? "EXPIRING"
            : "OK";
  return {
    id: r.id,
    series: r.series,
    doc_type: r.doc_type,
    kind: kindOf(r.series, r.doc_type),
    dgii_environment: r.dgii_environment,
    range_from: num(r.range_from),
    range_to: num(r.range_to),
    next_number: next,
    expires_on: expires,
    alert_threshold: num(r.alert_threshold),
    is_active: !!r.is_active,
    remaining: Math.max(0, remaining),
    next_ncf: remaining > 0 ? formatNcf(r.series, r.doc_type, next) : null,
    state,
  };
}

export async function listSequences(db: Queryable, businessId: string): Promise<Sequence[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT * FROM ncf_sequences WHERE business_id = ? ORDER BY series, dgii_environment, doc_type, range_from`,
    [businessId],
  );
  const today = businessDateToday();
  return rows.map((r) => toSequence(r, today));
}

/**
 * Avisos por tipo de comprobante, sumando todos sus rangos: si uno se agota pero hay otro con números, no hay alerta.
 * Solo mira los que usa el modo actual (y los B de contingencia, si el negocio es electrónico).
 */
export function sequenceAlerts(sequences: Sequence[], profile: FiscalProfile): string[] {
  const alerts: string[] = [];
  const groups = new Map<string, Sequence[]>();
  for (const s of sequences.filter((s) => s.is_active && (s.series === "B" || s.dgii_environment === profile.dgii_environment))) {
    if (s.series === "E" && profile.fiscal_mode === "TRADITIONAL") continue;
    const key = `${s.series}${s.doc_type}`;
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  for (const [key, list] of groups) {
    const label = `${key} (${RECEIPT_KINDS[list[0].kind!].label})`;
    const usable = list.filter((s) => s.state !== "EXPIRED" && s.state !== "EXHAUSTED");
    const left = usable.reduce((sum, s) => sum + s.remaining, 0);
    const threshold = Math.max(...list.map((s) => s.alert_threshold));
    if (left === 0) alerts.push(`${label}: no quedan comprobantes disponibles. Solicita más en la Oficina Virtual.`);
    else if (left <= threshold) alerts.push(`${label}: quedan solo ${left} comprobantes.`);
    const expiring = usable.filter((s) => s.expires_on && daysBetween(businessDateToday(), s.expires_on) <= EXPIRY_WARNING_DAYS);
    if (left > 0 && expiring.length > 0) alerts.push(`${label}: una secuencia vence el ${expiring[0].expires_on!.split("-").reverse().join("/")}.`);
  }
  return alerts;
}

/** Comprobantes de venta que hoy se pueden emitir: los que tienen números vigentes en la serie que toca. */
export function readySaleKinds(sequences: Sequence[], profile: FiscalProfile): SaleKind[] {
  const series: NcfSeries = profile.fiscal_mode === "ELECTRONIC" && !(profile.contingency_source && profile.contingency_policy === "SERIE_B") ? "E" : "B";
  const environment = series === "E" ? profile.dgii_environment : "";
  return SALE_KINDS.filter((kind) =>
    sequences.some((s) => s.kind === kind && s.series === series && s.dgii_environment === environment && (s.state === "OK" || s.state === "LOW" || s.state === "EXPIRING")),
  );
}

export type NewSequence = {
  kind: ReceiptKind;
  series: NcfSeries;
  range_from: number;
  range_to: number;
  next_number: number;
  expires_on: string | null;
  alert_threshold: number;
};

/** Registra un rango autorizado por la DGII. Los rangos de un mismo tipo no se pueden pisar. */
export async function createSequence(conn: Queryable, profile: FiscalProfile, s: NewSequence): Promise<string> {
  const docType = RECEIPT_KINDS[s.kind][s.series];
  const max = s.series === "B" ? 99_999_999 : 9_999_999_999;
  if (!(s.range_from >= 1 && s.range_to >= s.range_from && s.range_to <= max)) throw new HttpError(400, "El rango no es válido: revisa desde y hasta.");
  if (!(s.next_number >= s.range_from && s.next_number <= s.range_to)) throw new HttpError(400, "El próximo número debe estar dentro del rango.");
  if (needsExpiry(s.kind) && !s.expires_on) throw new HttpError(400, "Escribe la fecha de vencimiento que autorizó la DGII.");
  if (s.expires_on && s.expires_on < businessDateToday()) throw new HttpError(400, "Esa secuencia ya está vencida.");
  const environment = s.series === "E" ? profile.dgii_environment : "";
  // El perfil bloqueado evita que dos personas registren a la vez rangos que se pisan.
  await conn.query(`SELECT business_id FROM fiscal_profiles WHERE business_id = ? FOR UPDATE`, [profile.business_id]);
  const [overlap] = await conn.query<RowDataPacket[]>(
    `SELECT range_from, range_to FROM ncf_sequences
      WHERE business_id = ? AND series = ? AND doc_type = ? AND dgii_environment = ? AND range_from <= ? AND range_to >= ? LIMIT 1`,
    [profile.business_id, s.series, docType, environment, s.range_to, s.range_from],
  );
  if (overlap[0]) throw new HttpError(409, `Ese rango se pisa con otro ya registrado (del ${overlap[0].range_from} al ${overlap[0].range_to}).`);
  const id = crypto.randomUUID();
  await conn.query(
    `INSERT INTO ncf_sequences (id, business_id, series, doc_type, dgii_environment, range_from, range_to, next_number, expires_on, alert_threshold)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, profile.business_id, s.series, docType, environment, s.range_from, s.range_to, s.next_number, s.expires_on, s.alert_threshold],
  );
  return id;
}

/** Borra una secuencia registrada por error, solo si no se ha usado ningún número. */
export async function deleteSequence(conn: Queryable, businessId: string, id: string): Promise<void> {
  const [result] = await conn
    .query<ResultSetHeader>(
      `DELETE FROM ncf_sequences WHERE id = ? AND business_id = ?
          AND NOT EXISTS (SELECT 1 FROM fiscal_receipts r WHERE r.sequence_id = ncf_sequences.id)
          AND NOT EXISTS (SELECT 1 FROM ncf_range_voids v WHERE v.business_id = ncf_sequences.business_id AND v.series = ncf_sequences.series
                AND v.doc_type = ncf_sequences.doc_type AND v.dgii_environment = ncf_sequences.dgii_environment
                AND v.number_from <= ncf_sequences.range_to AND v.number_to >= ncf_sequences.range_from)`,
      [id, businessId],
    );
  if (result.affectedRows === 0) throw new HttpError(409, "No se puede borrar: ya se usaron números de esta secuencia. Puedes desactivarla.");
}

type Taken = { sequence_id: string; number: number; ncf: string; expires_on: string | null };

/**
 * Toma el próximo número. La fila queda bloqueada (FOR UPDATE) hasta el fin de la transacción: otra venta al mismo
 * tiempo espera y recibe el siguiente. Si la transacción se cancela, el número no se pierde. null si no quedan.
 */
export async function takeNumber(conn: Queryable, businessId: string, series: NcfSeries, docType: string, environment: string): Promise<Taken | null> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT id, next_number, expires_on FROM ncf_sequences
      WHERE business_id = ? AND series = ? AND doc_type = ? AND dgii_environment = ? AND is_active
        AND next_number <= range_to AND (expires_on IS NULL OR expires_on >= ?)
      ORDER BY range_from LIMIT 1 FOR UPDATE`,
    [businessId, series, docType, environment, businessDateToday()],
  );
  const r = rows[0];
  if (!r) return null;
  const number = num(r.next_number);
  await conn.query(`UPDATE ncf_sequences SET next_number = next_number + 1 WHERE id = ?`, [r.id]);
  return { sequence_id: r.id, number, ncf: formatNcf(series, docType, number), expires_on: r.expires_on ?? null };
}

/** Anula los próximos `count` números sin usar. Serie B va al 608; serie E queda por enviar en un ANECF. */
export async function voidUnusedNumbers(conn: Queryable, businessId: string, sequenceId: string, count: number, code: VoidCode): Promise<{ id: string; from: string; to: string }> {
  const [rows] = await conn.query<RowDataPacket[]>(`SELECT * FROM ncf_sequences WHERE id = ? AND business_id = ? FOR UPDATE`, [sequenceId, businessId]);
  const s = rows[0];
  if (!s) throw new HttpError(404, "Secuencia no encontrada.");
  const from = num(s.next_number);
  const to = from + count - 1;
  if (count < 1 || to > num(s.range_to)) throw new HttpError(400, `Quedan ${num(s.range_to) - from + 1} números sin usar en esa secuencia.`);
  await conn.query(`UPDATE ncf_sequences SET next_number = ? WHERE id = ?`, [to + 1, sequenceId]);
  const id = await insertRangeVoid(conn, businessId, s.series, s.doc_type, s.dgii_environment, from, to, code);
  return { id, from: formatNcf(s.series, s.doc_type, from), to: formatNcf(s.series, s.doc_type, to) };
}

async function insertRangeVoid(conn: Queryable, businessId: string, series: NcfSeries, docType: string, environment: string, from: number, to: number, code: VoidCode) {
  const id = crypto.randomUUID();
  await conn.query(
    `INSERT INTO ncf_range_voids (id, business_id, series, doc_type, dgii_environment, number_from, number_to, void_code, voided_on, dgii_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, businessId, series, docType, environment, from, to, code, businessDateToday(), series === "E" ? "PENDING" : "NOT_APPLICABLE"],
  );
  return id;
}

// ---------- Clientes ----------

export type Party = { tax_id: string | null; name: string | null; type: 1 | 2 | null };
export const NO_PARTY: Party = { tax_id: null, name: null, type: null };
const partyOf = (r: Receipt): Party => ({ tax_id: r.party_tax_id, name: r.party_name, type: r.party_tax_id ? (r.party_tax_id.length === 9 ? 1 : 2) : null });

/** Valida el RNC o la cédula. Uno que no cumple el dígito verificador solo pasa si un administrador ya lo confirmó. */
export async function resolveTaxId(db: Queryable, businessId: string, raw: string): Promise<TaxId> {
  const strict = parseTaxId(raw);
  if (strict) return strict;
  const loose = parseTaxId(raw, { trusted: true });
  if (loose) {
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT 1 FROM fiscal_customers WHERE business_id = ? AND tax_id = ? AND verified_manually`,
      [businessId, loose.id],
    );
    if (rows.length > 0) return loose;
  }
  throw new HttpError(400, "El RNC o la cédula no es válido: revisa los dígitos.");
}

/** Guarda al cliente para completar su nombre la próxima vez. */
async function rememberCustomer(conn: Queryable, businessId: string, party: Party, kind: ReceiptKind): Promise<void> {
  if (!party.tax_id || !party.name) return;
  const type = kind === "GUBERNAMENTAL" ? "GUBERNAMENTAL" : kind === "CONSUMO" ? "CONSUMIDOR" : "CONTRIBUYENTE";
  await conn.query(
    `INSERT INTO fiscal_customers (id, business_id, tax_id, name, customer_type) VALUES (?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE name = VALUES(name)`,
    [crypto.randomUUID(), businessId, party.tax_id, party.name, type],
  );
}

// ---------- Emisión ----------

export type IssueInput = {
  kind: ReceiptKind;
  party: Party;
  lines: TaxedLine[];
  totals: TaxTotals;
  prices_include_itbis: boolean;
  payments: Payments;
  payment_term?: 1 | 2 | 3;
  due_on?: string | null;
  income_type?: string;
  shift_id?: string | null;
  sale_id?: string | null;
  expense_id?: string | null;
  created_by?: string | null;
  /** Retenciones por línea (solo Compras). */
  withheld?: { itbis_cents: number; isr_cents: number }[];
  reference?: { receipt_id: string | null; ncf: string; issued_on: string; code: number; reason: string | null; itbis_refundable: boolean };
  /** El e-CF que reemplaza a un NCF de contingencia. */
  replaces_receipt_id?: string;
};

type Route = { series: "B"; contingency: boolean } | { series: "E"; certificate: Certificate };

/** ¿Serie B o E? Depende del modo del negocio, del certificado y de si hay contingencia. */
async function chooseSeries(conn: Queryable, profile: FiscalProfile, kind: ReceiptKind, replacing: boolean): Promise<Route> {
  if (profile.fiscal_mode === "TRADITIONAL" && !replacing) return { series: "B", contingency: false };
  const certificate = await getCertificate(conn, profile.business_id);
  if (certificate && (replacing || !profile.contingency_source || profile.contingency_policy === "OFFLINE_ECF")) return { series: "E", certificate };
  if (replacing) throw new HttpError(409, "No hay un certificado digital vigente para firmar.");
  if (!certificate && !profile.contingency_source) {
    await startContingency(conn, profile.business_id, "CERTIFICATE", "El certificado digital venció o no está disponible.");
  }
  // Sin secuencia B, pero con certificado, se sigue firmando sin conexión y se envía cuando vuelva.
  const [available] = await conn.query<RowDataPacket[]>(
    `SELECT 1 FROM ncf_sequences WHERE business_id = ? AND series = 'B' AND doc_type = ? AND is_active AND next_number <= range_to
        AND (expires_on IS NULL OR expires_on >= ?) LIMIT 1`,
    [profile.business_id, RECEIPT_KINDS[kind].B, businessDateToday()],
  );
  if (available.length > 0) return { series: "B", contingency: true };
  if (certificate) return { series: "E", certificate };
  throw new HttpError(409, `El certificado digital no está vigente y no hay secuencia ${RECEIPT_KINDS[kind].B} de serie B para contingencia.`);
}

/**
 * Emite un comprobante dentro de la transacción del llamador: toma el número, guarda todo y, si es electrónico, lo firma.
 * El envío a la DGII va después, fuera de la transacción (ver afterIssue en contingency.ts).
 */
export async function issueReceipt(conn: Queryable, profile: FiscalProfile, input: IssueInput): Promise<Receipt> {
  const { kind, party, totals } = input;
  const problem = buyerError(kind, totals.total_cents, party.tax_id, party.name);
  if (problem) throw new HttpError(400, problem);
  if (!(totals.total_cents > 0)) throw new HttpError(400, "El comprobante debe tener un monto mayor que cero.");
  if (paymentsTotal(input.payments) !== totals.total_cents) throw new HttpError(400, "Las formas de pago no suman el total del comprobante.");
  const exemptOnly = kind === "GASTOS_MENORES" || kind === "REGIMENES_ESPECIALES";
  if (exemptOnly && totals.exempt_cents !== totals.total_cents) throw new HttpError(400, `${RECEIPT_KINDS[kind].label}: solo admite montos exentos de ITBIS.`);

  const route = await chooseSeries(conn, profile, kind, !!input.replaces_receipt_id);
  const docType = RECEIPT_KINDS[kind][route.series];
  const environment = route.series === "E" ? profile.dgii_environment : "";
  const taken = await takeNumber(conn, profile.business_id, route.series, docType, environment);
  if (!taken) {
    throw new HttpError(409, `No quedan comprobantes ${route.series}${docType} (${RECEIPT_KINDS[kind].label}) vigentes. Carga una secuencia en Impuestos → Configuración.`);
  }
  const contingency = route.series === "B" && route.contingency;
  const sum = (key: "itbis_cents" | "isr_cents") => (input.withheld ?? []).reduce((s, w) => s + w[key], 0);
  const id = crypto.randomUUID();
  const ref = input.reference;
  const row: Record<string, unknown> = {
    id,
    business_id: profile.business_id,
    kind,
    series: route.series,
    doc_type: docType,
    ncf: taken.ncf,
    dgii_environment: environment,
    sequence_id: taken.sequence_id,
    sequence_expires_on: taken.expires_on,
    issued_on: businessDateToday(),
    issued_at: new Date(),
    shift_id: input.shift_id ?? null,
    sale_id: input.sale_id ?? null,
    expense_id: input.expense_id ?? null,
    created_by: input.created_by ?? null,
    party_tax_id: party.tax_id,
    party_id_type: party.type,
    party_name: party.name,
    modified_receipt_id: ref?.receipt_id ?? null,
    modified_ncf: ref?.ncf ?? null,
    modified_issued_on: ref?.issued_on ?? null,
    modification_code: ref?.code ?? null,
    modification_reason: ref?.reason ?? null,
    itbis_refundable: ref?.itbis_refundable ?? true,
    income_type: input.income_type ?? "01",
    payment_term: input.payment_term ?? 1,
    due_on: input.due_on ?? null,
    prices_include_itbis: input.prices_include_itbis,
    // Uno por uno: `totals` puede ser un comprobante completo (reemplazos y reemisiones).
    discount_cents: totals.discount_cents,
    taxed18_cents: totals.taxed18_cents,
    taxed16_cents: totals.taxed16_cents,
    taxed0_cents: totals.taxed0_cents,
    exempt_cents: totals.exempt_cents,
    itbis18_cents: totals.itbis18_cents,
    itbis16_cents: totals.itbis16_cents,
    total_cents: totals.total_cents,
    itbis_withheld_cents: sum("itbis_cents"),
    isr_withheld_cents: sum("isr_cents"),
    ...Object.fromEntries(PAYMENT_KEYS.map((k) => [`${k}_cents`, input.payments[k]])),
    is_contingency: contingency,
    replaces_receipt_id: input.replaces_receipt_id ?? null,
    dgii_status: route.series === "E" ? "PENDING" : "NOT_APPLICABLE",
  };
  const names = Object.keys(row);
  try {
    await conn.query(`INSERT INTO fiscal_receipts (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`, Object.values(row));
  } catch (error) {
    if (isDuplicateKey(error, "uq_fiscal_receipts_ncf")) throw new HttpError(409, `El comprobante ${taken.ncf} ya existe. Revisa el próximo número de la secuencia.`);
    throw error;
  }
  await conn.query(
    `INSERT INTO fiscal_receipt_lines (id, business_id, receipt_id, line_number, item_name, is_service, billing_indicator, quantity,
        unit_price_cents, discount_cents, amount_cents, base_cents, itbis_cents, itbis_withheld_cents, isr_withheld_cents) VALUES ?`,
    [
      input.lines.map((l, i) => [
        crypto.randomUUID(),
        profile.business_id,
        id,
        i + 1,
        l.item_name.slice(0, 150),
        l.is_service,
        l.billing_indicator,
        l.quantity,
        l.unit_price_cents,
        l.discount_cents,
        l.amount_cents,
        l.base_cents,
        l.itbis_cents,
        input.withheld?.[i]?.itbis_cents ?? 0,
        input.withheld?.[i]?.isr_cents ?? 0,
      ]),
    ],
  );
  if (contingency) {
    await conn.query(
      `INSERT INTO contingencia_queue (id, business_id, receipt_id, action, next_attempt_at) VALUES (?, ?, ?, 'REPLACE_WITH_ECF', UTC_TIMESTAMP())`,
      [crypto.randomUUID(), profile.business_id, id],
    );
  }
  if (!isPurchaseKind(kind) && !input.replaces_receipt_id) await rememberCustomer(conn, profile.business_id, party, kind);
  const receipt = (await findReceipt(conn, profile.business_id, id))!;
  if (route.series === "E") await signReceipt(conn, profile, route.certificate, receipt, await getReceiptLines(conn, profile.business_id, id));
  return receipt;
}

// ---------- Notas de crédito y débito ----------

export type NoteInput = {
  kind: "NOTA_CREDITO" | "NOTA_DEBITO";
  /** Monto con ITBIS. Sin monto = por todo lo que queda de la factura (solo nota de crédito). */
  amount_cents: number | null;
  /** Nota de débito: qué se está cobrando de más. Sin concepto se reparte entre las líneas de la factura. */
  concept?: { name: string; billing_indicator: Indicator } | null;
  reason: string;
  created_by: string | null;
  /** Al anular la venta, la nota queda en ese mismo turno. */
  shift_id?: string | null;
};

/**
 * Nota de crédito (04/34) o débito (03/33) sobre una factura emitida en Ordina. Las notas de un mismo tipo, sumadas, no
 * pasan del total de la factura. Una nota de crédito con más de 30 días ya no devuelve el ITBIS: sale solo por la base.
 */
export async function issueNote(conn: Queryable, profile: FiscalProfile, originalId: string, input: NoteInput): Promise<Receipt> {
  const businessId = profile.business_id;
  const original = await getReceipt(conn, businessId, originalId, { forUpdate: true });
  if (!isSaleKind(original.kind)) throw new HttpError(400, "Las notas solo se hacen sobre facturas de venta.");
  if (original.status === "VOIDED") throw new HttpError(409, "Esa factura está anulada.");
  if (original.replaces_receipt_id) throw new HttpError(409, "Haz la nota sobre el comprobante original que recibió el cliente.");
  if (original.dgii_status === "REJECTED") throw new HttpError(409, "La DGII rechazó esa factura: vuelve a emitirla en vez de hacerle una nota.");

  const [notes] = await conn.query<RowDataPacket[]>(
    `SELECT taxed18_cents + taxed16_cents + taxed0_cents + exempt_cents AS base, total_cents, itbis_refundable FROM fiscal_receipts
      WHERE modified_receipt_id = ? AND business_id = ? AND kind = ? AND status = 'ISSUED' AND dgii_status <> 'REJECTED' AND replaces_receipt_id IS NULL`,
    [originalId, businessId, input.kind],
  );
  // Una nota sin devolución de ITBIS solo guarda la base: se lleva a su equivalente con ITBIS para comparar.
  const already = notes.reduce(
    (sum, n) => sum + (n.itbis_refundable ? num(n.total_cents) : Math.round((num(n.base) * original.total_cents) / receiptBase(original))),
    0,
  );
  const amount = input.amount_cents ?? (input.kind === "NOTA_CREDITO" ? original.total_cents - already : 0);
  const problem = noteAmountError(original.total_cents, already, amount);
  if (problem) throw new HttpError(400, problem);

  const originalLines = await getReceiptLines(conn, businessId, originalId);
  const total = originalLines.reduce((s, l) => s + l.base_cents + l.itbis_cents, 0);
  let lines: LineInput[];
  let pricesIncludeItbis = true;
  if (input.concept) {
    lines = [{ item_name: input.concept.name, is_service: false, billing_indicator: input.concept.billing_indicator, quantity: 1, unit_price_cents: amount, discount_cents: 0 }];
  } else if (amount === total && already === 0) {
    lines = originalLines.map((l) => ({ ...l }));
    pricesIncludeItbis = original.prices_include_itbis;
  } else {
    const shares = allocate(amount, originalLines.map((l) => l.base_cents + l.itbis_cents));
    lines = originalLines
      .map((l, i) => ({ ...l, quantity: 1, unit_price_cents: shares[i], discount_cents: 0 }))
      .filter((l) => l.unit_price_cents > 0);
  }
  let tax = computeTax(lines, pricesIncludeItbis);
  const refundable = input.kind === "NOTA_DEBITO" || refundsItbis(original.issued_on, businessDateToday());
  if (!refundable) {
    const bases = tax.lines.map((l) => ({ ...l, quantity: 1, unit_price_cents: l.base_cents, discount_cents: 0, amount_cents: l.base_cents, itbis_cents: 0 }));
    const t = tax.totals;
    tax = { lines: bases, totals: { ...t, itbis18_cents: 0, itbis16_cents: 0, discount_cents: 0, total_cents: t.total_cents - t.itbis18_cents - t.itbis16_cents } };
    pricesIncludeItbis = false;
  }

  const isElectronic = profile.fiscal_mode === "ELECTRONIC";
  const replacement = isElectronic && original.replaced_by_receipt_id ? await findReceipt(conn, businessId, original.replaced_by_receipt_id) : null;
  const target = replacement ?? original;
  const shares = allocate(tax.totals.total_cents, PAYMENT_KEYS.map((k) => original.payments[k]));
  const fullCredit = input.kind === "NOTA_CREDITO" && amount === original.total_cents;
  return issueReceipt(conn, profile, {
    kind: input.kind,
    party: partyOf(original),
    lines: tax.lines,
    totals: tax.totals,
    prices_include_itbis: pricesIncludeItbis,
    payments: Object.fromEntries(PAYMENT_KEYS.map((k, i) => [k, shares[i]])) as Payments,
    payment_term: original.payment_term as 1 | 2 | 3,
    due_on: null,
    income_type: original.income_type,
    shift_id: input.shift_id ?? null,
    created_by: input.created_by,
    reference: {
      receipt_id: original.id,
      ncf: target.ncf,
      issued_on: target.issued_on,
      code: fullCredit ? MODIFICATION.VOIDS : MODIFICATION.FIXES_AMOUNT,
      reason: input.reason.slice(0, 90),
      itbis_refundable: refundable,
    },
  });
}

// ---------- Anulación ----------

export type VoidResult = { action: "VOIDED" | "CREDIT_NOTE"; receipt: Receipt; note?: Receipt };

/**
 * Anula un comprobante. Serie B: queda anulado y va al 608. Serie E: si ya se envió, la DGII solo acepta una nota de
 * crédito por el total (E34); si nunca salió o fue rechazado, se anula y su número va a un ANECF.
 */
export async function voidReceipt(
  conn: Queryable,
  profile: FiscalProfile,
  id: string,
  input: { code: VoidCode; reason: string; created_by: string | null },
): Promise<VoidResult> {
  const businessId = profile.business_id;
  const receipt = await getReceipt(conn, businessId, id, { forUpdate: true });
  if (receipt.status === "VOIDED") throw new HttpError(409, "Este comprobante ya está anulado.");
  if (receipt.replaces_receipt_id) throw new HttpError(409, "Anula el comprobante original que recibió el cliente.");
  const [notes] = await conn.query<RowDataPacket[]>(
    `SELECT ncf FROM fiscal_receipts WHERE modified_receipt_id = ? AND business_id = ? AND status = 'ISSUED' AND dgii_status <> 'REJECTED'
        AND replaces_receipt_id IS NULL LIMIT 1`,
    [id, businessId],
  );
  if (notes[0]) throw new HttpError(409, `Este comprobante ya tiene la nota ${notes[0].ncf}.`);

  const isNote = receipt.kind === "NOTA_CREDITO" || receipt.kind === "NOTA_DEBITO";
  const sent = receipt.series === "E" ? receipt.dgii_status !== "REJECTED" && receipt.dgii_attempts > 0 : !!receipt.replaced_by_receipt_id;
  if (sent) {
    if (isNote || isPurchaseKind(receipt.kind)) {
      throw new HttpError(409, "La DGII ya tiene este comprobante. Corrígelo con otra nota o en la Oficina Virtual con tu contador.");
    }
    const note = await issueNote(conn, profile, id, {
      kind: "NOTA_CREDITO",
      amount_cents: null,
      reason: input.reason,
      created_by: input.created_by,
      shift_id: receipt.shift_id,
    });
    return { action: "CREDIT_NOTE", receipt, note };
  }

  const today = businessDateToday();
  if (receipt.series === "B" && receipt.issued_on.slice(0, 7) !== today.slice(0, 7)) {
    throw new HttpError(409, "Este comprobante es de otro mes y ya se reporta en el 607: usa una nota de crédito.");
  }
  await conn.query(
    `UPDATE fiscal_receipts SET status = 'VOIDED', void_code = ?, void_reason = ?, voided_on = ? WHERE id = ? AND business_id = ?`,
    [input.code, input.reason.slice(0, 255), today, id, businessId],
  );
  await conn.query(`UPDATE contingencia_queue SET status = 'CANCELLED', completed_at = UTC_TIMESTAMP() WHERE receipt_id = ? AND status <> 'DONE'`, [id]);
  await conn.query(`UPDATE supplier_documents SET status = 'VOIDED' WHERE receipt_id = ? AND business_id = ?`, [id, businessId]);
  if (receipt.series === "E") {
    const number = Number(receipt.ncf.slice(3));
    await insertRangeVoid(conn, businessId, "E", receipt.doc_type, receipt.dgii_environment, number, number, input.code);
  }
  return { action: "VOIDED", receipt: await getReceipt(conn, businessId, id) };
}

/** Emite de nuevo, con otro número, un e-CF que la DGII rechazó. El rechazado queda anulado. */
export async function reissueRejected(conn: Queryable, profile: FiscalProfile, id: string, createdBy: string | null, party?: Party): Promise<Receipt> {
  const old = await getReceipt(conn, profile.business_id, id, { forUpdate: true });
  if (old.dgii_status !== "REJECTED" || old.status === "VOIDED") throw new HttpError(409, "Solo se vuelve a emitir un comprobante rechazado por la DGII.");
  const lines = await getReceiptLines(conn, profile.business_id, id);
  await conn.query(
    `UPDATE fiscal_receipts SET status = 'VOIDED', void_code = '04', void_reason = 'Rechazado por la DGII y emitido de nuevo', voided_on = ? WHERE id = ?`,
    [businessDateToday(), id],
  );
  const fresh = await issueReceipt(conn, profile, {
    kind: old.kind,
    party: party ?? partyOf(old),
    lines,
    totals: old,
    prices_include_itbis: old.prices_include_itbis,
    payments: old.payments,
    payment_term: old.payment_term as 1 | 2 | 3,
    due_on: old.due_on,
    income_type: old.income_type,
    shift_id: old.shift_id,
    sale_id: old.sale_id,
    created_by: createdBy,
    withheld: lines.map((l) => ({ itbis_cents: l.itbis_withheld_cents, isr_cents: l.isr_withheld_cents })),
    replaces_receipt_id: old.replaces_receipt_id ?? undefined,
    reference: old.modified_ncf
      ? {
          receipt_id: old.modified_receipt_id,
          ncf: old.modified_ncf,
          issued_on: old.modified_issued_on!,
          code: old.modification_code!,
          reason: old.modification_reason,
          itbis_refundable: old.itbis_refundable,
        }
      : undefined,
  });
  if (old.replaces_receipt_id) {
    await conn.query(`UPDATE fiscal_receipts SET replaced_by_receipt_id = ? WHERE id = ?`, [fresh.id, old.replaces_receipt_id]);
  }
  await conn.query(`UPDATE supplier_documents SET receipt_id = ?, ncf = ? WHERE receipt_id = ? AND business_id = ?`, [fresh.id, fresh.ncf, id, profile.business_id]);
  return fresh;
}

/** El e-CF que reemplaza a un NCF de serie B dado en contingencia (CodigoModificacion 4). Solo va a la DGII. */
export async function issueReplacement(conn: Queryable, profile: FiscalProfile, id: string): Promise<Receipt | null> {
  const original = await getReceipt(conn, profile.business_id, id, { forUpdate: true });
  if (original.status === "VOIDED" || !original.is_contingency) return null;
  if (original.replaced_by_receipt_id) return getReceipt(conn, profile.business_id, original.replaced_by_receipt_id);
  const lines = await getReceiptLines(conn, profile.business_id, id);
  let reference: IssueInput["reference"] = {
    receipt_id: null,
    ncf: original.ncf,
    issued_on: original.issued_on,
    code: MODIFICATION.REPLACES_CONTINGENCY,
    reason: null,
    itbis_refundable: true,
  };
  if (original.modified_ncf) {
    // Una nota sigue apuntando a su factura (la DGII solo acepta los códigos 1, 2 y 3 en notas). Si la factura también
    // fue de contingencia, primero se reemplaza ella.
    const invoice = original.modified_receipt_id ? await findReceipt(conn, profile.business_id, original.modified_receipt_id) : null;
    if (invoice?.is_contingency && !invoice.replaced_by_receipt_id) throw new HttpError(409, "Primero hay que reemplazar la factura de esta nota.");
    const target = invoice?.replaced_by_receipt_id ? await getReceipt(conn, profile.business_id, invoice.replaced_by_receipt_id) : null;
    reference = {
      receipt_id: original.modified_receipt_id,
      ncf: target?.ncf ?? original.modified_ncf,
      issued_on: target?.issued_on ?? original.modified_issued_on!,
      code: original.modification_code!,
      reason: original.modification_reason,
      itbis_refundable: original.itbis_refundable,
    };
  }
  const replacement = await issueReceipt(conn, profile, {
    kind: original.kind,
    party: partyOf(original),
    lines,
    totals: original,
    prices_include_itbis: original.prices_include_itbis,
    payments: original.payments,
    payment_term: original.payment_term as 1 | 2 | 3,
    due_on: original.due_on,
    income_type: original.income_type,
    withheld: lines.map((l) => ({ itbis_cents: l.itbis_withheld_cents, isr_cents: l.isr_withheld_cents })),
    reference,
    replaces_receipt_id: id,
  });
  await conn.query(`UPDATE fiscal_receipts SET replaced_by_receipt_id = ? WHERE id = ?`, [replacement.id, id]);
  // En el 606 el documento de la compra pasa a ser el electrónico.
  await conn.query(`UPDATE supplier_documents SET ncf = ? WHERE receipt_id = ? AND business_id = ?`, [replacement.ncf, id, profile.business_id]);
  return replacement;
}
