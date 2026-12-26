import "server-only";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getDb, num, type Queryable } from "../db";
import { logServerError } from "../http";
import { businessDateToday } from "../time";
import { checkTrack, type Dgii, DgiiError, findRfce, findTrackId, sendAnecf, sendEcf, sendRfce, type Verdict } from "./dgiiClient";
import { buildAnecf, buildEcf, buildRfce, type EcfDocument, ecfDateTime } from "./ecfXmlBuilder";
import { type Certificate, type FiscalProfile, startContingency } from "./profile";
import { getReceipt, type Receipt, type ReceiptLine } from "./receipts";
import { isLargeConsumerSale } from "./rules";
import { type DgiiEnvironment, formatNcf } from "./types";
import { securityCode, sha256Hex, signXml } from "./xml-signer";

/** Los XML firmados se conservan 10 años. */
const RETENTION_YEARS = 10;

export type EcfFileKind = "ECF" | "RFCE" | "ANECF" | "ACECF" | "RECEIVED";

export async function storeXml(conn: Queryable, businessId: string, receiptId: string | null, kind: EcfFileKind, fileName: string, xml: string): Promise<string> {
  const id = crypto.randomUUID();
  const today = businessDateToday();
  const until = `${Number(today.slice(0, 4)) + RETENTION_YEARS}-${today.slice(5, 7)}-${today.slice(5) === "02-29" ? "28" : today.slice(8)}`;
  await conn.query(
    `INSERT INTO ecf_files (id, business_id, receipt_id, kind, file_name, xml, sha256, retain_until) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, businessId, receiptId, kind, fileName.slice(0, 80), xml, sha256Hex(xml), until],
  );
  return id;
}

async function readXml(db: Queryable, businessId: string, receiptId: string, kind: EcfFileKind): Promise<{ xml: string; file_name: string }> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT xml, file_name FROM ecf_files WHERE business_id = ? AND receipt_id = ? AND kind = ? ORDER BY created_at DESC LIMIT 1`,
    [businessId, receiptId, kind],
  );
  if (!rows[0]) throw new Error("Falta el XML firmado del comprobante.");
  return { xml: rows[0].xml, file_name: rows[0].file_name };
}

function toDocument(profile: FiscalProfile, r: Receipt, lines: ReceiptLine[], signedAt: string): EcfDocument {
  return {
    kind: r.kind,
    encf: r.ncf,
    sequence_expires_on: r.sequence_expires_on,
    issued_on: r.issued_on,
    signed_at: signedAt,
    emitter: {
      rnc: profile.rnc,
      legal_name: profile.legal_name,
      trade_name: profile.trade_name,
      address: profile.fiscal_address,
      municipality_code: profile.municipality_code,
      province_code: profile.province_code,
      phone: profile.phone,
      email: profile.email,
      economic_activity: profile.economic_activity,
    },
    buyer: { tax_id: r.party_tax_id, name: r.party_name },
    income_type: r.income_type,
    payment_term: r.payment_term,
    due_on: r.due_on,
    payments: r.payments,
    prices_include_itbis: r.prices_include_itbis,
    itbis_refundable: r.itbis_refundable,
    lines,
    totals: r,
    itbis_withheld_cents: r.itbis_withheld_cents,
    isr_withheld_cents: r.isr_withheld_cents,
    reference: r.modified_ncf
      ? { ncf: r.modified_ncf, issued_on: r.modified_issued_on!, code: r.modification_code!, reason: r.modification_reason }
      : null,
  };
}

/** Firma el e-CF y guarda el XML dentro de la misma transacción que lo emitió. Consumo < RD$250,000 guarda además su resumen. */
export async function signReceipt(conn: Queryable, profile: FiscalProfile, certificate: Certificate, receipt: Receipt, lines: ReceiptLine[]): Promise<void> {
  const signedAt = ecfDateTime(new Date());
  const doc = toDocument(profile, receipt, lines, signedAt);
  const xml = signXml(buildEcf(doc), certificate.credentials);
  const code = securityCode(xml);
  const fileName = `${profile.rnc}${receipt.ncf}.xml`;
  await storeXml(conn, profile.business_id, receipt.id, "ECF", fileName, xml);
  const summary = receipt.kind === "CONSUMO" && !isLargeConsumerSale(receipt.total_cents);
  if (summary) await storeXml(conn, profile.business_id, receipt.id, "RFCE", fileName, signXml(buildRfce(doc, code), certificate.credentials));
  receipt.dgii_sent_as = summary ? "RFCE" : "ECF";
  receipt.security_code = code;
  receipt.signed_at = signedAt;
  await conn.query(`UPDATE fiscal_receipts SET dgii_sent_as = ?, security_code = ?, signed_at = ? WHERE id = ?`, [receipt.dgii_sent_as, code, signedAt, receipt.id]);
}

// ---------- Envío ----------

export function dgiiFor(profile: FiscalProfile, certificate: Certificate, environment?: string): Dgii {
  return {
    environment: (environment || profile.dgii_environment) as DgiiEnvironment,
    rnc: profile.rnc,
    credentials: { ...certificate.credentials, serial_number: certificate.serial_number },
  };
}

export async function logTransmission(
  db: Queryable,
  businessId: string,
  receiptId: string | null,
  service: string,
  environment: string,
  result: { outcome: string; http_status: number | null; response: string },
): Promise<void> {
  await db
    .query(
      `INSERT INTO ecf_transmissions (id, business_id, receipt_id, service, dgii_environment, outcome, http_status, response) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), businessId, receiptId, service, environment, result.outcome, result.http_status, result.response.slice(0, 4000)],
    )
    .catch((error) => logServerError("ecf_transmissions", error));
}

/** Pone (o reactiva) un e-CF en la cola para enviarlo cuando vuelva el servicio. */
async function enqueueResend(db: Queryable, businessId: string, receiptId: string, reason: string): Promise<void> {
  await db.query(
    `INSERT INTO contingencia_queue (id, business_id, receipt_id, action, next_attempt_at, last_error) VALUES (?, ?, ?, 'RESEND_ECF', UTC_TIMESTAMP(), ?)
     ON DUPLICATE KEY UPDATE status = IF(status = 'PROCESSING', status, 'PENDING'), last_error = VALUES(last_error)`,
    [crypto.randomUUID(), businessId, receiptId, reason.slice(0, 500)],
  );
}

async function saveVerdict(db: Queryable, businessId: string, receiptId: string, v: Verdict): Promise<void> {
  await db.query(
    `UPDATE fiscal_receipts SET dgii_status = ?, dgii_track_id = COALESCE(?, dgii_track_id), dgii_message = ?, dgii_locked_at = NULL, dgii_updated_at = UTC_TIMESTAMP()
      WHERE id = ? AND business_id = ?`,
    [v.status, v.track_id, v.message || null, receiptId, businessId],
  );
}

export type TransmitOutcome = "DONE" | "BUSY" | "WAITING" | "FAILED" | "NO_CONNECTION";

/**
 * Envía un e-CF ya firmado. Solo un proceso a la vez puede tomarlo (estado SENDING). Si un envío anterior quedó sin
 * respuesta, primero le pregunta a la DGII si ya lo tiene, para no mandarlo dos veces.
 */
export async function transmitReceipt(profile: FiscalProfile, certificate: Certificate, receiptId: string): Promise<TransmitOutcome> {
  const db = await getDb();
  const businessId = profile.business_id;
  const before = await getReceipt(db, businessId, receiptId);
  if (before.modified_ncf?.startsWith("E")) {
    // La DGII rechaza una nota si todavía no tiene la factura que modifica.
    const [target] = await db.query<RowDataPacket[]>(
      `SELECT dgii_status FROM fiscal_receipts WHERE business_id = ? AND ncf = ? AND dgii_environment = ?`,
      [businessId, before.modified_ncf, before.dgii_environment],
    );
    if (target[0] && ["PENDING", "SENDING"].includes(target[0].dgii_status)) return "WAITING";
  }
  const [claim] = await db.query<ResultSetHeader>(
    `UPDATE fiscal_receipts SET dgii_status = 'SENDING', dgii_locked_at = UTC_TIMESTAMP(), dgii_attempts = dgii_attempts + 1
      WHERE id = ? AND business_id = ? AND status = 'ISSUED'
        AND (dgii_status = 'PENDING' OR (dgii_status = 'SENDING' AND dgii_locked_at < UTC_TIMESTAMP() - INTERVAL 5 MINUTE))`,
    [receiptId, businessId],
  );
  if (claim.affectedRows === 0) return "BUSY";
  const receipt = await getReceipt(db, businessId, receiptId);
  const dgii = dgiiFor(profile, certificate, receipt.dgii_environment);
  const service = receipt.dgii_sent_as === "RFCE" ? "RecepcionFC" : "Recepcion";

  const attempt = async (retrying: boolean): Promise<Verdict> => {
    if (retrying) {
      if (receipt.dgii_sent_as === "RFCE") {
        const found = await findRfce(dgii, receipt.ncf, receipt.security_code!);
        if (found && found.status !== "REJECTED") return found;
      } else {
        const trackId = await findTrackId(dgii, receipt.ncf);
        if (trackId) return { status: "SENT", track_id: trackId, message: "", http_status: 200, raw: "" };
      }
    }
    const file = await readXml(db, businessId, receiptId, receipt.dgii_sent_as!);
    return receipt.dgii_sent_as === "RFCE" ? sendRfce(dgii, file.xml, file.file_name) : sendEcf(dgii, file.xml, file.file_name);
  };

  try {
    let result: Verdict;
    try {
      result = await attempt(before.dgii_attempts > 0);
    } catch (error) {
      // Un corte de un segundo no debe abrir contingencia: se intenta una vez más.
      if (!(error instanceof DgiiError) || error.kind !== "CONNECTION") throw error;
      result = await attempt(true);
    }
    await saveVerdict(db, businessId, receiptId, result);
    await logTransmission(db, businessId, receiptId, service, receipt.dgii_environment, { outcome: result.status, http_status: result.http_status, response: result.raw });
    return "DONE";
  } catch (error) {
    const e = error instanceof DgiiError ? error : null;
    if (!e) logServerError("enviar e-CF", error);
    const message = e?.message ?? "Error interno al enviar el comprobante.";
    const rejected = e?.kind === "REJECTED";
    await db.query(
      `UPDATE fiscal_receipts SET dgii_status = ?, dgii_message = ?, dgii_locked_at = NULL, dgii_updated_at = UTC_TIMESTAMP() WHERE id = ? AND business_id = ?`,
      [rejected ? "REJECTED" : "PENDING", message, receiptId, businessId],
    );
    await logTransmission(db, businessId, receiptId, service, receipt.dgii_environment, { outcome: e?.kind ?? "ERROR", http_status: e?.status ?? null, response: message });
    if (rejected) return "DONE";
    await enqueueResend(db, businessId, receiptId, message);
    if (e?.kind !== "CONNECTION") return "FAILED";
    await startContingency(db, businessId, "CONNECTION", message);
    return "NO_CONNECTION";
  }
}

/** Pregunta por un e-CF en proceso. true si ya hay respuesta final. */
export async function pollReceipt(profile: FiscalProfile, certificate: Certificate, receipt: Receipt): Promise<boolean> {
  if (!receipt.dgii_track_id) return false;
  const db = await getDb();
  const result = await checkTrack(dgiiFor(profile, certificate, receipt.dgii_environment), receipt.dgii_track_id);
  if (!result || result.status === "SENT") return false;
  await saveVerdict(db, profile.business_id, receipt.id, result);
  await logTransmission(db, profile.business_id, receipt.id, "ConsultaResultado", receipt.dgii_environment, {
    outcome: result.status,
    http_status: result.http_status,
    response: result.raw,
  });
  return true;
}

// ---------- ANECF: secuencias electrónicas anuladas ----------

/** Firma y envía los rangos de e-NCF anulados que siguen pendientes. */
export async function sendPendingRangeVoids(profile: FiscalProfile, certificate: Certificate): Promise<number> {
  const db = await getDb();
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT * FROM ncf_range_voids WHERE business_id = ? AND series = 'E' AND dgii_status = 'PENDING' ORDER BY created_at LIMIT 20`,
    [profile.business_id],
  );
  let sent = 0;
  for (const r of rows) {
    if (r.dgii_environment === "CerteCF") {
      await db.query(`UPDATE ncf_range_voids SET dgii_status = 'REJECTED', dgii_message = 'CerteCF no tiene servicio de anulación.' WHERE id = ?`, [r.id]);
      continue;
    }
    const from = formatNcf("E", r.doc_type, num(r.number_from));
    const to = formatNcf("E", r.doc_type, num(r.number_to));
    const xml = signXml(buildAnecf(profile.rnc, [{ doc_type: r.doc_type, from, to }], ecfDateTime(new Date())), certificate.credentials);
    const fileName = `ANECF${profile.rnc}${from}.xml`;
    const answer = await sendAnecf(dgiiFor(profile, certificate, r.dgii_environment), xml, fileName);
    const fileId = await storeXml(db, profile.business_id, null, "ANECF", fileName, xml);
    await db.query(`UPDATE ncf_range_voids SET dgii_status = ?, dgii_message = ?, file_id = ? WHERE id = ?`, [
      answer.accepted ? "ACCEPTED" : "REJECTED",
      answer.message || null,
      fileId,
      r.id,
    ]);
    await logTransmission(db, profile.business_id, null, "AnulacionRangos", r.dgii_environment, {
      outcome: answer.accepted ? "ACCEPTED" : "REJECTED",
      http_status: answer.http_status,
      response: answer.raw,
    });
    sent += 1;
  }
  return sent;
}

