import type { RowDataPacket } from "mysql2/promise";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb, withTransaction } from "@/lib/db";
import { requireProfile } from "@/lib/fiscal/profile";
import { isoDate } from "@/lib/fiscal/purchases";
import { getReceipt, getReceiptLines, receiptItbis, toReceipt } from "@/lib/fiscal/receipts";
import { handleError, HttpError, readJson } from "@/lib/http";
import { isCents } from "@/lib/money";
import { isUuid } from "@/lib/queries";

/** Detalle: líneas, notas, documento que lo reemplaza e historial con la DGII. */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Comprobante no encontrado.");
    const db = await getDb();
    await requireProfile(db, session.businessId);
    const receipt = await getReceipt(db, session.businessId, id);
    const [related] = await db.query<RowDataPacket[]>(
      `SELECT * FROM fiscal_receipts WHERE business_id = ? AND (modified_receipt_id = ? OR replaces_receipt_id = ? OR id = ?) ORDER BY issued_at`,
      [session.businessId, id, id, receipt.replaces_receipt_id ?? receipt.modified_receipt_id ?? ""],
    );
    const [log] = await db.query<RowDataPacket[]>(
      `SELECT service, outcome, http_status, response, created_at FROM ecf_transmissions WHERE business_id = ? AND receipt_id = ? ORDER BY created_at DESC LIMIT 20`,
      [session.businessId, id],
    );
    return Response.json({ receipt, lines: await getReceiptLines(db, session.businessId, id), related: related.map(toReceipt), transmissions: log });
  } catch (error) {
    return handleError(error, "GET /api/fiscal/receipts/[id]");
  }
}

/** Anota lo que el cliente retuvo al pagar. Cuerpo: { itbis_withheld_cents, isr_withheld_cents, withheld_on } */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Comprobante no encontrado.");
    const body = await readJson(request);
    const { itbis_withheld_cents: itbis, isr_withheld_cents: isr } = body;
    if (!isCents(itbis) || !isCents(isr)) throw new HttpError(400, "El monto retenido no es válido.");
    const withheldOn = itbis + isr > 0 ? isoDate(body.withheld_on, "La fecha de retención") : null;
    await withTransaction(async (conn) => {
      await requireProfile(conn, session.businessId);
      const receipt = await getReceipt(conn, session.businessId, id, { forUpdate: true });
      if (receipt.kind !== "CREDITO_FISCAL" && receipt.kind !== "GUBERNAMENTAL" && receipt.kind !== "REGIMENES_ESPECIALES") {
        throw new HttpError(400, "Solo retienen los clientes con crédito fiscal, régimen especial o gubernamentales.");
      }
      if (receipt.status === "VOIDED") throw new HttpError(409, "Este comprobante está anulado.");
      if (itbis > receiptItbis(receipt)) throw new HttpError(400, "El ITBIS retenido no puede ser mayor que el facturado.");
      if (itbis + isr > receipt.total_cents) throw new HttpError(400, "La retención es mayor que la factura.");
      if (withheldOn && withheldOn < receipt.issued_on) throw new HttpError(400, "La fecha de retención es anterior a la factura.");
      await conn.query(`UPDATE fiscal_receipts SET itbis_withheld_cents = ?, isr_withheld_cents = ?, withheld_on = ? WHERE id = ?`, [itbis, isr, withheldOn, id]);
    });
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "PATCH /api/fiscal/receipts/[id]");
  }
}
