import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { getDb, isDuplicateKey, num, type Queryable, withTransaction } from "../db";
import { HttpError, text } from "../http";
import { DgiiError, sendAcecf } from "./dgiiClient";
import { purchaseNcfError } from "./dgiiTxtExporter";
import { buildAcecf, ecfDateTime } from "./ecfXmlBuilder";
import { dgiiFor, logTransmission, storeXml } from "./ecfService";
import { type FiscalProfile, getCertificate } from "./profile";
import { insertPurchase, readClassification } from "./purchases";
import { readReceivedEcf } from "./receivedEcf";
import { signXml } from "./xml-signer";

export type ReceivedDocument = {
  id: string;
  file_id: string;
  issuer_rnc: string;
  issuer_name: string;
  encf: string;
  doc_type: string;
  modified_ncf: string | null;
  issued_on: string;
  goods_cents: number;
  services_cents: number;
  itbis_cents: number;
  selective_tax_cents: number;
  other_taxes_cents: number;
  tip_cents: number;
  total_cents: number;
  signature_valid: boolean;
  approval_status: "PENDING" | "APPROVED" | "REJECTED";
  rejection_reason: string | null;
  dgii_status: "NOT_SENT" | "ACCEPTED" | "REJECTED" | "ERROR";
  dgii_message: string | null;
};

const toReceived = (r: RowDataPacket): ReceivedDocument => ({
  id: r.id,
  file_id: r.file_id,
  issuer_rnc: r.issuer_rnc,
  issuer_name: r.issuer_name,
  encf: r.encf,
  doc_type: r.doc_type,
  modified_ncf: r.modified_ncf ?? null,
  issued_on: r.issued_on,
  goods_cents: num(r.goods_cents),
  services_cents: num(r.services_cents),
  itbis_cents: num(r.itbis_cents),
  selective_tax_cents: num(r.selective_tax_cents),
  other_taxes_cents: num(r.other_taxes_cents),
  tip_cents: num(r.tip_cents),
  total_cents: num(r.total_cents),
  signature_valid: !!r.signature_valid,
  approval_status: r.approval_status,
  rejection_reason: r.rejection_reason ?? null,
  dgii_status: r.dgii_status,
  dgii_message: r.dgii_message ?? null,
});

export async function listReceived(db: Queryable, businessId: string): Promise<ReceivedDocument[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT * FROM received_ecf WHERE business_id = ? ORDER BY approval_status = 'PENDING' DESC, issued_on DESC, created_at DESC LIMIT 200`,
    [businessId],
  );
  return rows.map(toReceived);
}

/** Guarda el XML de un proveedor. Tiene que estar firmado, sin alterar y dirigido al RNC del negocio. */
export async function receiveXml(profile: FiscalProfile, xml: string): Promise<{ id: string; encf: string }> {
  let ecf;
  try {
    ecf = readReceivedEcf(xml);
  } catch (error) {
    throw new HttpError(400, (error as Error).message);
  }
  if (!ecf.signature_valid) throw new HttpError(400, "La firma digital del archivo no es válida: pudo cambiarse después de firmado. Pídelo otra vez al proveedor.");
  if (ecf.buyer_rnc !== profile.rnc) throw new HttpError(400, `Este comprobante es para el RNC ${ecf.buyer_rnc ?? "(sin comprador)"}, no para el de tu negocio.`);
  if (ecf.issuer_rnc === profile.rnc) throw new HttpError(400, "Este comprobante lo emitió tu propio negocio.");
  const problem = purchaseNcfError(ecf.encf, ecf.modified_ncf);
  if (problem) throw new HttpError(400, problem);
  const id = crypto.randomUUID();
  try {
    await withTransaction(async (conn) => {
      const fileId = await storeXml(conn, profile.business_id, null, "RECEIVED", `${ecf.issuer_rnc}${ecf.encf}.xml`, xml);
      const { buyer_rnc: _buyer, ...fields } = ecf;
      const row: Record<string, unknown> = { id, business_id: profile.business_id, file_id: fileId, ...fields };
      const names = Object.keys(row);
      await conn.query(`INSERT INTO received_ecf (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`, Object.values(row));
    });
  } catch (error) {
    if (isDuplicateKey(error, "uq_received_ecf_encf")) throw new HttpError(409, `El comprobante ${ecf.encf} de ese proveedor ya está cargado.`);
    throw error;
  }
  return { id, encf: ecf.encf };
}

async function getReceived(db: Queryable, businessId: string, id: string, { forUpdate = false } = {}): Promise<ReceivedDocument> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT * FROM received_ecf WHERE id = ? AND business_id = ?${forUpdate ? " FOR UPDATE" : ""}`, [id, businessId]);
  if (!rows[0]) throw new HttpError(404, "Comprobante no encontrado.");
  return toReceived(rows[0]);
}

/**
 * Aprobación o rechazo comercial. Al aprobar, la compra queda registrada para el 606 y el IT-1. Después se envía el
 * ACECF firmado a la DGII; si ese envío falla, la decisión queda guardada y se puede reintentar.
 */
export async function decideReceived(profile: FiscalProfile, id: string, body: Record<string, unknown>): Promise<ReceivedDocument> {
  const approve = body.approve === true;
  const reason = approve ? null : text(body.rejection_reason, "el motivo del rechazo", { max: 250 });
  await withTransaction(async (conn) => {
    const doc = await getReceived(conn, profile.business_id, id, { forUpdate: true });
    if (doc.approval_status !== "PENDING") throw new HttpError(409, "Este comprobante ya tiene respuesta.");
    if (approve) {
      await insertPurchase(
        conn,
        profile.business_id,
        {
          ...readClassification(body),
          supplier_id: doc.issuer_rnc,
          supplier_name: doc.issuer_name,
          ncf: doc.encf,
          modified_ncf: doc.modified_ncf,
          invoice_date: doc.issued_on,
          services_cents: doc.services_cents,
          goods_cents: doc.goods_cents,
          itbis_cents: doc.itbis_cents,
          selective_tax_cents: doc.selective_tax_cents,
          other_taxes_cents: doc.other_taxes_cents,
          tip_cents: doc.tip_cents,
        },
        { source: "RECEIVED_ECF", received_ecf_id: id },
      );
    }
    await conn.query(`UPDATE received_ecf SET approval_status = ?, rejection_reason = ?, approved_at = UTC_TIMESTAMP() WHERE id = ?`, [
      approve ? "APPROVED" : "REJECTED",
      reason,
      id,
    ]);
  });
  return sendDecision(profile, id);
}

/** Firma y envía el ACECF. Se puede repetir mientras la DGII no lo haya aceptado. */
export async function sendDecision(profile: FiscalProfile, id: string): Promise<ReceivedDocument> {
  const db = await getDb();
  const doc = await getReceived(db, profile.business_id, id);
  if (doc.approval_status === "PENDING") throw new HttpError(409, "Primero aprueba o rechaza el comprobante.");
  if (doc.dgii_status === "ACCEPTED") return doc;
  const save = (status: ReceivedDocument["dgii_status"], message: string | null, fileId: string | null = null) =>
    db.query(`UPDATE received_ecf SET dgii_status = ?, dgii_message = ?, acecf_file_id = COALESCE(?, acecf_file_id) WHERE id = ?`, [status, message, fileId, id]);
  const certificate = await getCertificate(db, profile.business_id);
  if (!certificate) {
    await save("NOT_SENT", "Falta un certificado digital vigente para avisar a la DGII.");
    return getReceived(db, profile.business_id, id);
  }
  const xml = signXml(
    buildAcecf({
      issuer_rnc: doc.issuer_rnc,
      buyer_rnc: profile.rnc,
      encf: doc.encf,
      issued_on: doc.issued_on,
      total_cents: doc.total_cents,
      approved: doc.approval_status === "APPROVED",
      rejection_reason: doc.rejection_reason,
      signed_at: ecfDateTime(new Date()),
    }),
    certificate.credentials,
  );
  const fileName = `${profile.rnc}${doc.encf}.xml`;
  try {
    const answer = await sendAcecf(dgiiFor(profile, certificate), xml, fileName);
    const fileId = await storeXml(db, profile.business_id, null, "ACECF", fileName, xml);
    await save(answer.accepted ? "ACCEPTED" : "REJECTED", answer.message || null, fileId);
    await logTransmission(db, profile.business_id, null, "AprobacionComercial", profile.dgii_environment, {
      outcome: answer.accepted ? "ACCEPTED" : "REJECTED",
      http_status: answer.http_status,
      response: answer.raw,
    });
  } catch (error) {
    if (!(error instanceof DgiiError)) throw error;
    await save("ERROR", error.message);
  }
  return getReceived(db, profile.business_id, id);
}
