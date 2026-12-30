import { requireBusinessSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { handleError } from "@/lib/http";
import { listRecentSales } from "@/lib/sales";

/** Las 5 ventas más recientes del negocio, de cualquier turno, con las anuladas: { sales: RecentSale[] }. */
export async function GET(request: Request) {
  try {
    const { businessId } = await requireBusinessSession(request);
    return Response.json({ sales: await listRecentSales(await getDb(), businessId) });
  } catch (error) {
    return handleError(error, "GET /api/sales/recent");
  }
}
