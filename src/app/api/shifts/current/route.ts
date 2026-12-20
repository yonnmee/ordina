import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { handleError } from "@/lib/http";
import { computeShiftTotals, getOpenShift } from "@/lib/queries";

/** Turno abierto con su cuadre en vivo (o null si no hay). */
export async function GET(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const db = (await getDb());
    const shift = await getOpenShift(db);
    const totals = shift ? await computeShiftTotals(db, shift) : null;
    return Response.json({ shift, totals }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleError(error, "GET /api/shifts/current");
  }
}
