import { requireBusinessSession } from "@/lib/auth";
import { requireBusiness } from "@/lib/business";
import { getDb } from "@/lib/db";
import { handleError, HttpError } from "@/lib/http";
import { reportFromRequest } from "@/lib/report-route";
import { reportToCsv } from "@/lib/report-text";

/** Descarga CSV del reporte. Mismos parámetros que /api/reports. */
export async function GET(request: Request) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const report = await reportFromRequest(request, businessId);
    if (!report) throw new HttpError(404, "No hay turnos para exportar.");
    const dates = report.kind === "shift" ? report.shift.business_date : `${report.from}_a_${report.to}`;
    const name = `ordina-reporte-${dates}${report.channel ? `-${report.channel}` : ""}.csv`;
    return new Response("\uFEFF" + reportToCsv(report, (await requireBusiness(await getDb(), businessId)).currency_symbol), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return handleError(error);
  }
}
