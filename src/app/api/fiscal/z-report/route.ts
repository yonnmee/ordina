import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { zBlocks } from "@/lib/fiscal/documents";
import { printable } from "@/lib/fiscal/downloads";
import { requireProfile } from "@/lib/fiscal/profile";
import { isoDate } from "@/lib/fiscal/purchases";
import { zByDate, zByShift } from "@/lib/fiscal/zReport";
import { handleError, HttpError } from "@/lib/http";
import { isUuid } from "@/lib/queries";

/** Cierre diario / Reporte Z: ?shift_id= (un turno) o ?date=AAAA-MM-DD (todo el día). &format=html|pdf para imprimir. */
export async function GET(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const db = await getDb();
    const profile = await requireProfile(db, session.businessId);
    const params = new URL(request.url).searchParams;
    const shiftId = params.get("shift_id");
    if (shiftId && !isUuid(shiftId)) throw new HttpError(404, "Turno no encontrado.");
    const date = shiftId ? null : isoDate(params.get("date"), "La fecha")!;
    const view = shiftId ? await zByShift(db, profile, shiftId) : await zByDate(db, profile, date!);
    if (params.get("format")) {
      const name = view.stored ? `Z-${String(view.stored.z_number).padStart(6, "0")}` : `cierre-${view.report.business_date}`;
      return printable(request, name, zBlocks(view.report, view.stored));
    }
    return Response.json(view);
  } catch (error) {
    return handleError(error, "GET /api/fiscal/z-report");
  }
}
