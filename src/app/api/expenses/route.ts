import { requireAdmin } from "@/lib/auth";
import { getPool, withTransaction } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { EXPENSE_CATEGORIES, PAYMENT_SOURCES } from "@/lib/labels";
import { isCents } from "@/lib/money";
import { getOpenShift, isUuid } from "@/lib/queries";
import { listExpenses } from "@/lib/sales";

/** Gastos de un turno (?shift_id=...; por defecto el turno abierto). */
export async function GET(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const db = getPool();
    const param = new URL(request.url).searchParams.get("shift_id");
    let shiftId: string | null = null;
    if (param) {
      if (!isUuid(param)) throw new HttpError(400, "Turno no válido.");
      shiftId = param;
    } else {
      shiftId = (await getOpenShift(db))?.id ?? null;
    }
    return Response.json({ expenses: shiftId ? await listExpenses(db, shiftId) : [] });
  } catch (error) {
    return handleError(error);
  }
}

/** Registra un gasto en el turno abierto. */
export async function POST(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const body = await readJson(request);
    const description = text(body.description, "la descripción", { max: 255 })!;
    const category = body.category;
    if (!EXPENSE_CATEGORIES.includes(category as never)) throw new HttpError(400, "Elige una categoría.");
    const source = body.payment_source;
    if (!PAYMENT_SOURCES.includes(source as never)) throw new HttpError(400, "Elige el origen del fondo.");
    if (!isCents(body.amount_cents, { allowZero: false })) throw new HttpError(400, "El monto debe ser mayor que cero.");
    const amount = body.amount_cents;

    const id = await withTransaction(async (conn) => {
      const shift = await getOpenShift(conn, { forUpdate: true });
      if (!shift) throw new HttpError(409, "No hay turno abierto. Abre uno en CONFIGURACIÓN.");
      const newId = crypto.randomUUID();
      await conn.query(
        `INSERT INTO expenses (id, shift_id, category, payment_source, amount_cents, description, status)
         VALUES (?, ?, ?, ?, ?, ?, 'active')`,
        [newId, shift.id, category, source, amount, description],
      );
      return newId;
    });
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    return handleError(error);
  }
}
