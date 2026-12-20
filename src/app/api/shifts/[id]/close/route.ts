import { requireAdmin } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isCents } from "@/lib/money";
import { computeShiftTotals, getClosing, getShift, isUuid } from "@/lib/queries";

/**
 * Cierra el turno. Del navegador solo llegan closed_by, counted_cash_cents y closing_note;
 * todos los montos del cuadre se recalculan aquí, dentro de la transacción.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Turno no encontrado.");
    const body = await readJson(request);
    const closedBy = text(body.closed_by, "quién cierra el turno", { max: 100 })!;
    const note = text(body.closing_note, "la nota de cierre", { max: 2000, required: false });
    if (!isCents(body.counted_cash_cents)) throw new HttpError(400, "El efectivo contado no es válido.");
    const counted = body.counted_cash_cents;

    const closing = await withTransaction(async (conn) => {
      // Bloquea el turno: ninguna venta o gasto nuevo entra mientras se cierra.
      const shift = await getShift(conn, id, { forUpdate: true });
      if (!shift) throw new HttpError(404, "Turno no encontrado.");
      if (shift.status !== "open") throw new HttpError(409, "Este turno ya está cerrado.");
      const t = await computeShiftTotals(conn, shift);
      await conn.query(
        `INSERT INTO shift_closings
           (id, shift_id, closed_by, sales_cash_cents, sales_transfer_cents, expenses_cash_cents,
            expenses_transfer_cents, expected_cash_cents, counted_cash_cents, difference_cents, closing_note)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          shift.id,
          closedBy,
          t.sales_cash_cents,
          t.sales_transfer_cents,
          t.expenses_cash_cents,
          t.expenses_transfer_cents,
          t.expected_cash_cents,
          counted,
          counted - t.expected_cash_cents,
          note,
        ],
      );
      await conn.query(`UPDATE shifts SET status = 'closed' WHERE id = ?`, [shift.id]);
      return getClosing(conn, shift.id);
    });
    return Response.json({ closing });
  } catch (error) {
    return handleError(error);
  }
}
