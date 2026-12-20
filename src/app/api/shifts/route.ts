import { requireAdmin } from "@/lib/auth";
import { getDb, isDuplicateKey } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isCents } from "@/lib/money";
import { getShift, listShifts } from "@/lib/queries";
import { businessDateToday } from "@/lib/time";

/** Lista de turnos (fecha, quién abrió, estado) para elegir cuál revisar. */
export async function GET(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    return Response.json({ shifts: await listShifts((await getDb())) });
  } catch (error) {
    return handleError(error, "GET /api/shifts");
  }
}

/** Abre un turno nuevo. */
export async function POST(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const body = await readJson(request);
    const openedBy = text(body.opened_by, "quién abre el turno", { max: 100 })!;
    if (!isCents(body.opening_cash_cents)) throw new HttpError(400, "El fondo inicial no es válido.");
    const id = crypto.randomUUID();
    try {
      await (await getDb()).query(
        `INSERT INTO shifts (id, business_date, opened_by, opening_cash_cents) VALUES (?, ?, ?, ?)`,
        [id, businessDateToday(), openedBy, body.opening_cash_cents],
      );
    } catch (error) {
      if (isDuplicateKey(error, "one_open_shift_at_a_time")) {
        throw new HttpError(409, "Ya hay un turno abierto. Ciérralo en REPORTE antes de abrir otro.");
      }
      throw error;
    }
    return Response.json({ shift: await getShift((await getDb()), id) }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/shifts");
  }
}
