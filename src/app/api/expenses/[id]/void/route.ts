import type { RowDataPacket } from "mysql2/promise";
import { requireAdmin } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isUuid } from "@/lib/queries";

/** Anula un gasto (nunca DELETE). Pide void_reason. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Gasto no encontrado.");
    const reason = text((await readJson(request)).void_reason, "el motivo de la anulación", { max: 1000 })!;
    await withTransaction(async (conn) => {
      const [rows] = await conn.query<RowDataPacket[]>(
        `SELECT e.status, sh.status AS shift_status
           FROM expenses e INNER JOIN shifts sh ON sh.id = e.shift_id
          WHERE e.id = ? FOR UPDATE`,
        [id],
      );
      const row = rows[0];
      if (!row) throw new HttpError(404, "Gasto no encontrado.");
      if (row.status === "voided") throw new HttpError(409, "Este gasto ya está anulado.");
      if (row.shift_status !== "open") throw new HttpError(409, "No se puede anular: el turno ya está cerrado.");
      await conn.query(`UPDATE expenses SET status = 'voided', void_reason = ? WHERE id = ?`, [reason, id]);
    });
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
