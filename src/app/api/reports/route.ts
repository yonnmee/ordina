import { requireAdmin } from "@/lib/auth";
import { handleError } from "@/lib/http";
import { reportFromRequest } from "@/lib/report-route";

/**
 * Reporte de un turno: cuadre, ventas por canal, gastos por categoría,
 * productos más vendidos y ventas/gastos por hora.
 * ?shift_id=<uuid> (opcional) &channel=counter|whatsapp|app (opcional)
 */
export async function GET(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    return Response.json({ report: await reportFromRequest(request) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleError(error);
  }
}
