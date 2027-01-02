import { after } from "next/server";
import { sendClosingAlert } from "@/lib/alerts";
import { requireBusinessSession } from "@/lib/auth";
import { auditMoney, recordAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { storeZ } from "@/lib/fiscal/zReport";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isCents } from "@/lib/money";
import { parsePersonName } from "@/lib/person-name";
import { computeShiftTotals, getClosing, getShift, isUuid } from "@/lib/queries";

/**
 * Cierra el turno. Del navegador solo llegan closed_by, counted_cash_cents y closing_note;
 * todos los montos del cuadre se recalculan aquí, dentro de la transacción.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    const { businessId } = session;
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Turno no encontrado.");
    const body = await readJson(request);
    const closedBy = parsePersonName(text(body.closed_by, "quién cierra el turno", { max: 100 })!);
    if (!closedBy) throw new HttpError(400, "Quien cierra el turno debe ser un nombre: solo letras, sin números.");
    const note = text(body.closing_note, "la nota de cierre", { max: 2000, required: false });
    if (!isCents(body.counted_cash_cents)) throw new HttpError(400, "El efectivo contado no es válido.");
    const counted = body.counted_cash_cents;

    let businessDate = "";
    const closing = await withTransaction(async (conn) => {
      // Bloquea el turno: ninguna venta o gasto nuevo entra mientras se cierra.
      const shift = await getShift(conn, businessId, id, { forUpdate: true });
      if (!shift) throw new HttpError(404, "Turno no encontrado.");
      if (shift.status !== "open") throw new HttpError(409, "Este turno ya está cerrado.");
      businessDate = shift.business_date;
      const t = await computeShiftTotals(conn, businessId, shift);
      await conn.query(
        `INSERT INTO shift_closings
           (id, business_id, shift_id, closed_by, sales_cash_cents, sales_transfer_cents, expenses_cash_cents,
            expenses_transfer_cents, expected_cash_cents, counted_cash_cents, difference_cents, closing_note,
            deposits_cash_cents, deposits_transfer_cents)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          businessId,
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
          t.deposits_cash_cents,
          t.deposits_transfer_cents,
        ],
      );
      await conn.query(`UPDATE shifts SET status = 'closed' WHERE id = ? AND business_id = ?`, [shift.id, businessId]);
      // Con facturación fiscal activa, el cierre deja guardado su reporte Z.
      await storeZ(conn, businessId, shift);
      return getClosing(conn, businessId, shift.id);
    });
    // Alerta silenciosa por correo si el descuadre pasa de 100.00 (en la moneda del negocio). Va después de responder:
    // el cierre ya quedó guardado y un fallo del correo no lo afecta.
    if (closing) after(() => sendClosingAlert(businessId, closing, businessDate));
    if (closing) {
      const diff = closing.difference_cents;
      await recordAudit(session, "shift.close", {
        entity: "shift",
        id,
        detail: `Cerró: ${closedBy}. ${diff === 0 ? "Cuadró" : `${diff < 0 ? "Faltante" : "Sobrante"} de ${await auditMoney(businessId, Math.abs(diff))}`}`,
      });
    }
    return Response.json({ closing });
  } catch (error) {
    return handleError(error);
  }
}
