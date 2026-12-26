import "server-only";
import { after } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { getDb, num, withTransaction } from "../db";
import { logServerError } from "../http";
import { authenticate, DgiiError } from "./dgiiClient";
import { dgiiFor, pollReceipt, sendPendingRangeVoids, transmitReceipt } from "./ecfService";
import { issueReplacement } from "./ncfService";
import { type Certificate, countRows, endContingency, type FiscalProfile, getCertificate, getProfile, startContingency } from "./profile";
import { type Receipt, toReceipt } from "./receipts";

/** Tiempo entre pruebas automáticas de conexión durante una contingencia. */
const PROBE_SECONDS = 60;
const BATCH = 25;
/** Tope de cada sincronización: las funciones de Vercel tienen un límite de tiempo y lo que falte sigue en la próxima. */
const BUDGET_MS = 40_000;
/** Espera entre intentos: 1, 2, 4… hasta 60 minutos. */
const RETRY = "UTC_TIMESTAMP() + INTERVAL LEAST(POW(2, GREATEST(attempts - 1, 0)), 60) MINUTE";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Después de responder al cajero: envía los e-CF recién emitidos y consulta el resultado. Un fallo aquí nunca afecta la
 * venta, que ya quedó guardada; lo pendiente se retoma en la próxima sincronización.
 */
export function afterIssue(businessId: string, receipts: (Receipt | null | undefined)[]): void {
  const ids = receipts.flatMap((r) => (r?.series === "E" && r.status === "ISSUED" ? [r.id] : []));
  // Reemplazos de contingencia y números electrónicos anulados (ANECF) salen con la sincronización.
  const needsSync = receipts.some((r) => r?.is_contingency || (r?.series === "E" && r.status === "VOIDED"));
  if (ids.length === 0 && !needsSync) return;
  after(async () => {
    try {
      const db = await getDb();
      const profile = await getProfile(db, businessId);
      if (!profile) return;
      if (needsSync || profile.contingency_source) {
        await syncBusiness(businessId);
        return;
      }
      const certificate = await getCertificate(db, businessId);
      if (!certificate) return;
      for (const id of ids) {
        if ((await transmitReceipt(profile, certificate, id)) !== "DONE") return;
      }
      await waitForResults(businessId, profile, certificate, ids);
    } catch (error) {
      logServerError("envío a la DGII", error);
    }
  });
}

async function waitForResults(businessId: string, profile: FiscalProfile, certificate: Certificate, ids: string[]): Promise<void> {
  const db = await getDb();
  for (const wait of [1_000, 3_000, 6_000]) {
    const [rows] = await db.query<RowDataPacket[]>(`SELECT * FROM fiscal_receipts WHERE business_id = ? AND id IN (?) AND dgii_status = 'SENT'`, [businessId, ids]);
    if (rows.length === 0) return;
    await sleep(wait);
    for (const r of rows) await pollReceipt(profile, certificate, toReceipt(r));
  }
}

export type SyncResult = {
  /** Mensaje corto para la pantalla. */
  message: string;
  in_contingency: boolean;
  replaced: number;
  sent: number;
  checked: number;
  pending: number;
};

/**
 * Pone al día al negocio con la DGII: prueba la conexión, sale de contingencia si volvió, reemplaza los NCF de
 * contingencia por su e-CF, envía lo pendiente y consulta lo que está en proceso. Se puede llamar varias veces a la vez:
 * cada fila la toma un solo proceso.
 */
export async function syncBusiness(businessId: string, { force = false } = {}): Promise<SyncResult> {
  const started = Date.now();
  const db = await getDb();
  const result: SyncResult = { message: "No hay nada pendiente.", in_contingency: false, replaced: 0, sent: 0, checked: 0, pending: 0 };
  const profile = await getProfile(db, businessId);
  if (!profile) return result;
  const pendingCount = async () =>
    (await countRows(db, `SELECT COUNT(*) AS n FROM fiscal_receipts WHERE business_id = ? AND status = 'ISSUED' AND dgii_status IN ('PENDING', 'SENDING', 'SENT')`, [businessId])) +
    (await countRows(
      db,
      `SELECT COUNT(*) AS n FROM contingencia_queue WHERE business_id = ? AND action = 'REPLACE_WITH_ECF' AND status IN ('PENDING', 'PROCESSING')`,
      [businessId],
    )) +
    (await countRows(db, `SELECT COUNT(*) AS n FROM ncf_range_voids WHERE business_id = ? AND dgii_status = 'PENDING'`, [businessId]));
  result.pending = await pendingCount();
  result.in_contingency = !!profile.contingency_source;
  if (result.pending === 0 && !profile.contingency_source) return result;

  const certificate = await getCertificate(db, businessId);
  if (!certificate) {
    result.message = "No hay un certificado digital vigente. Sube uno nuevo para continuar.";
    return result;
  }

  // Un solo proceso prueba la conexión; los demás esperan a la próxima.
  if (profile.contingency_source && profile.contingency_source !== "MANUAL") {
    const [turn] = await db.query<ResultSetHeader>(
      `UPDATE fiscal_profiles SET last_probe_at = UTC_TIMESTAMP()
        WHERE business_id = ? AND (? OR last_probe_at IS NULL OR last_probe_at < UTC_TIMESTAMP() - INTERVAL ? SECOND)`,
      [businessId, force, PROBE_SECONDS],
    );
    if (turn.affectedRows === 0 && !force) {
      result.message = "En contingencia. La conexión se prueba sola cada minuto mientras haya ventas.";
      return result;
    }
  }
  try {
    await authenticate(dgiiFor(profile, certificate), { fresh: !!profile.contingency_source });
  } catch (error) {
    if (!(error instanceof DgiiError)) throw error;
    if (error.kind === "CONNECTION") {
      await startContingency(db, businessId, "CONNECTION", error.message);
      result.in_contingency = true;
    }
    result.message = error.message;
    return result;
  }
  if (profile.contingency_source && profile.contingency_source !== "MANUAL") {
    await endContingency(db, businessId);
    result.in_contingency = false;
  }

  const hasTime = () => Date.now() - started < BUDGET_MS;
  const sentIds: string[] = [];

  // 1. Cola de contingencia, en orden: primero las facturas y después sus notas.
  const [queue] = await db.query<RowDataPacket[]>(
    `SELECT q.id, q.receipt_id, q.action FROM contingencia_queue q INNER JOIN fiscal_receipts r ON r.id = q.receipt_id
      WHERE q.business_id = ? AND (q.action = 'RESEND_ECF' OR ?)
        AND ((q.status = 'PENDING' AND (? OR q.next_attempt_at <= UTC_TIMESTAMP()))
          OR (q.status = 'PROCESSING' AND q.locked_at < UTC_TIMESTAMP() - INTERVAL 5 MINUTE))
      ORDER BY r.issued_at, r.ncf LIMIT ?`,
    [businessId, profile.contingency_source !== "MANUAL", force, BATCH],
  );
  for (const item of queue) {
    if (!hasTime()) break;
    const [claim] = await db.query<ResultSetHeader>(
      `UPDATE contingencia_queue SET status = 'PROCESSING', locked_at = UTC_TIMESTAMP(), attempts = attempts + 1
        WHERE id = ? AND (status = 'PENDING' OR (status = 'PROCESSING' AND locked_at < UTC_TIMESTAMP() - INTERVAL 5 MINUTE))`,
      [item.id],
    );
    if (claim.affectedRows === 0) continue;
    try {
      let receiptId: string = item.receipt_id;
      if (item.action === "REPLACE_WITH_ECF") {
        const replacement = await withTransaction((conn) => issueReplacement(conn, profile, receiptId));
        if (!replacement) {
          await db.query(`UPDATE contingencia_queue SET status = 'CANCELLED', completed_at = UTC_TIMESTAMP() WHERE id = ?`, [item.id]);
          continue;
        }
        // El reemplazo ya existe: si el envío falla, queda en la cola como RESEND_ECF con su propia fila.
        receiptId = replacement.id;
        await db.query(`UPDATE contingencia_queue SET status = 'DONE', result_receipt_id = ?, last_error = NULL, completed_at = UTC_TIMESTAMP() WHERE id = ?`, [
          receiptId,
          item.id,
        ]);
        result.replaced += 1;
      }
      const outcome = await transmitReceipt(profile, certificate, receiptId);
      if (outcome === "DONE") {
        sentIds.push(receiptId);
        result.sent += 1;
      }
      if (item.action === "RESEND_ECF") {
        const [state] = await db.query<RowDataPacket[]>(`SELECT dgii_status FROM fiscal_receipts WHERE id = ?`, [receiptId]);
        if (["PENDING", "SENDING"].includes(state[0]?.dgii_status)) {
          await db.query(`UPDATE contingencia_queue SET status = 'PENDING', locked_at = NULL, next_attempt_at = ${RETRY} WHERE id = ?`, [item.id]);
        } else {
          await db.query(`UPDATE contingencia_queue SET status = 'DONE', last_error = NULL, completed_at = UTC_TIMESTAMP() WHERE id = ?`, [item.id]);
        }
      }
      if (outcome === "NO_CONNECTION") {
        result.in_contingency = true;
        result.message = "Se perdió la conexión con la DGII. Lo que falta se enviará solo cuando vuelva.";
        result.pending = await pendingCount();
        return result;
      }
    } catch (error) {
      logServerError("cola de contingencia", error);
      await db.query(`UPDATE contingencia_queue SET status = 'PENDING', locked_at = NULL, last_error = ?, next_attempt_at = ${RETRY} WHERE id = ?`, [
        (error as Error).message.slice(0, 500),
        item.id,
      ]);
    }
  }

  // 2. e-CF firmados que nadie llegó a enviar (por ejemplo, si el servidor se detuvo después de la venta).
  const [orphans] = await db.query<RowDataPacket[]>(
    `SELECT id FROM fiscal_receipts r WHERE business_id = ? AND status = 'ISSUED'
        AND (dgii_status = 'PENDING' OR (dgii_status = 'SENDING' AND dgii_locked_at < UTC_TIMESTAMP() - INTERVAL 5 MINUTE))
        AND issued_at < UTC_TIMESTAMP() - INTERVAL ? SECOND
        AND NOT EXISTS (SELECT 1 FROM contingencia_queue q WHERE q.receipt_id = r.id AND q.action = 'RESEND_ECF' AND q.status IN ('PENDING', 'PROCESSING'))
      ORDER BY issued_at, ncf LIMIT ?`,
    [businessId, force ? 0 : 60, BATCH],
  );
  for (const { id } of orphans) {
    if (!hasTime()) break;
    const outcome = await transmitReceipt(profile, certificate, id);
    if (outcome === "DONE") {
      sentIds.push(id);
      result.sent += 1;
    }
    if (outcome === "NO_CONNECTION") {
      result.in_contingency = true;
      break;
    }
  }

  // 3. Números anulados y resultados de los que están en proceso.
  if (!result.in_contingency) {
    try {
      await sendPendingRangeVoids(profile, certificate);
      const [processing] = await db.query<RowDataPacket[]>(
        `SELECT * FROM fiscal_receipts WHERE business_id = ? AND status = 'ISSUED' AND dgii_status = 'SENT' ORDER BY COALESCE(dgii_updated_at, issued_at) LIMIT ?`,
        [businessId, BATCH * 2],
      );
      for (const r of processing) {
        if (!hasTime()) break;
        if (await pollReceipt(profile, certificate, toReceipt(r))) result.checked += 1;
        else await db.query(`UPDATE fiscal_receipts SET dgii_updated_at = UTC_TIMESTAMP() WHERE id = ?`, [r.id]);
      }
      if (sentIds.length > 0 && hasTime()) await waitForResults(businessId, profile, certificate, sentIds);
    } catch (error) {
      if (!(error instanceof DgiiError)) throw error;
      result.message = error.message;
    }
  }

  result.pending = await pendingCount();
  result.message = result.pending === 0 ? "Todo está al día con la DGII." : `Quedan ${num(result.pending)} pendientes; se seguirán enviando solos.`;
  return result;
}
