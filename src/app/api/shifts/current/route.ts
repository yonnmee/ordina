import { requireBusinessSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { handleError } from "@/lib/http";
import { computeShiftTotals, getOpenShift } from "@/lib/queries";

/** Turno abierto con su cuadre en vivo (o null si no hay). */
export async function GET(request: Request) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const db = (await getDb());
    const shift = await getOpenShift(db, businessId);
    const totals = shift ? await computeShiftTotals(db, businessId, shift) : null;
    return Response.json({ shift, totals }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleError(error, "GET /api/shifts/current");
  }
}
