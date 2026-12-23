import type { RowDataPacket } from "mysql2/promise";
import { requireBusinessSession } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isUuid } from "@/lib/queries";

/** Anula una venta (nunca DELETE). Pide void_reason. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Venta no encontrada.");
    const reason = text((await readJson(request)).void_reason, "el motivo de la anulación", { max: 1000 })!;
    await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT s.status, sh.status AS shift_status
           FROM sales s INNER JOIN shifts sh ON sh.id = s.shift_id
          WHERE s.id = ? AND s.business_id = ? FOR UPDATE`,
        [id, businessId],
      );
      const row = rows[0];
      if (!row) throw new HttpError(404, "Venta no encontrada.");
      if (row.status === "voided") throw new HttpError(409, "Esta venta ya está anulada.");
      if (row.shift_status !== "open") throw new HttpError(409, "No se puede anular: el turno ya está cerrado.");
      await conn.query(`UPDATE sales SET status = 'voided', void_reason = ? WHERE id = ? AND business_id = ?`, [reason, id, businessId]);
    });
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
