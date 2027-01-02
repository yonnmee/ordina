import { requireBusinessSession } from "@/lib/auth";
import { auditMoney, recordAudit } from "@/lib/audit";
import { getDb, isDuplicateKey } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isCents } from "@/lib/money";
import { getShift, listShifts } from "@/lib/queries";
import { businessDateToday } from "@/lib/time";

/** Lista de turnos (fecha, quién abrió, estado) para elegir cuál revisar. */
export async function GET(request: Request) {
  try {
    const { businessId } = await requireBusinessSession(request);
    return Response.json({ shifts: await listShifts(await getDb(), businessId) });
  } catch (error) {
    return handleError(error, "GET /api/shifts");
  }
}

/** Abre un turno nuevo. */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    const { businessId } = session;
    const body = await readJson(request);
    const openedBy = text(body.opened_by, "quién abre el turno", { max: 100 })!;
    if (!isCents(body.opening_cash_cents)) throw new HttpError(400, "El fondo inicial no es válido.");
    const id = crypto.randomUUID();
    try {
      await (await getDb()).query(
        `INSERT INTO shifts (id, business_id, business_date, opened_by, opening_cash_cents) VALUES (?, ?, ?, ?, ?)`,
        [id, businessId, businessDateToday(), openedBy, body.opening_cash_cents],
      );
    } catch (error) {
      if (isDuplicateKey(error, "one_open_shift_per_business")) {
        throw new HttpError(409, "Ya hay un turno abierto. Ciérralo en Reporte antes de abrir otro.");
      }
      throw error;
    }
    await recordAudit(session, "shift.open", { entity: "shift", id, detail: `Abrió: ${openedBy}. Fondo inicial: ${await auditMoney(businessId, body.opening_cash_cents)}` });
    return Response.json({ shift: await getShift(await getDb(), businessId, id) }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/shifts");
  }
}
