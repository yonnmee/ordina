import type { RowDataPacket } from "mysql2/promise";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { afterIssue } from "@/lib/fiscal/contingency";
import { voidForSale } from "@/lib/fiscal/saleReceipts";
import { isVoidCode } from "@/lib/fiscal/types";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isUuid } from "@/lib/queries";
import { restoreSaleStock } from "@/lib/recipes";

/**
 * Anula una venta (nunca DELETE) y devuelve al inventario los insumos que descontó. Pide void_reason. Su comprobante fiscal, si tiene, se anula en la misma transacción con
 * void_code (motivo del 608; por defecto "04 Corrección de la información") o, si la DGII ya lo recibió, sale una nota de crédito.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { businessId, userId } = session;
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Venta no encontrada.");
    const body = await readJson(request);
    const reason = text(body.void_reason, "el motivo de la anulación", { max: 1000 })!;
    const code = body.void_code ?? "04";
    if (!isVoidCode(code)) throw new HttpError(400, "Elige el motivo de la anulación.");
    const fiscal = await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT s.status, s.shift_id, sh.status AS shift_status
           FROM sales s INNER JOIN shifts sh ON sh.id = s.shift_id
          WHERE s.id = ? AND s.business_id = ? FOR UPDATE`,
        [id, businessId],
      );
      const row = rows[0];
      if (!row) throw new HttpError(404, "Venta no encontrada.");
      if (row.status === "voided") throw new HttpError(409, "Esta venta ya está anulada.");
      if (row.shift_status !== "open") throw new HttpError(409, "No se puede anular: el turno ya está cerrado.");
      await conn.query(`UPDATE sales SET status = 'voided', void_reason = ? WHERE id = ? AND business_id = ?`, [reason, id, businessId]);
      await restoreSaleStock(conn, businessId, id, row.shift_id);
      return voidForSale(conn, businessId, id, { code, reason, created_by: userId });
    });
    if (fiscal) afterIssue(businessId, [fiscal.note ?? fiscal.receipt]);
    await recordAudit(session, "sale.void", { entity: "sale", id, detail: `Motivo: ${reason}` });
    return Response.json({ ok: true, credit_note: fiscal?.note?.ncf ?? null });
  } catch (error) {
    return handleError(error);
  }
}
