import { requireBusinessSession } from "@/lib/auth";
import { handleError } from "@/lib/http";
import { reportFromRequest } from "@/lib/report-route";

/**
 * Reporte de un turno o de un rango de fechas: cuadre, ventas por canal, gastos por categoría,
 * productos más vendidos y ventas/gastos por hora.
 * ?shift_id=<uuid> (opcional) o ?from=YYYY-MM-DD&to=YYYY-MM-DD (suma todos los turnos de esas fechas)
 * &channel=counter|whatsapp|app (opcional)
 */
export async function GET(request: Request) {
  try {
    const { businessId } = await requireBusinessSession(request);
    return Response.json({ report: await reportFromRequest(request, businessId) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleError(error);
  }
}
