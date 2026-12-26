import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb, withTransaction } from "@/lib/db";
import { isPeriod } from "@/lib/fiscal/dgiiTxtExporter";
import { requireProfile } from "@/lib/fiscal/profile";
import { listPurchases, registerPurchase } from "@/lib/fiscal/purchases";
import { handleError, HttpError, readJson } from "@/lib/http";

/** Compras y gastos con comprobante de un mes (?period=AAAAMM). */
export async function GET(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const db = await getDb();
    await requireProfile(db, session.businessId);
    const period = new URL(request.url).searchParams.get("period");
    if (!isPeriod(period)) throw new HttpError(400, "Elige el mes.");
    return Response.json({ purchases: await listPurchases(db, session.businessId, period) });
  } catch (error) {
    return handleError(error, "GET /api/fiscal/purchases");
  }
}

/** Registra el comprobante que entregó un proveedor (ver registerPurchase). */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const body = await readJson(request);
    const id = await withTransaction(async (conn) => {
      await requireProfile(conn, session.businessId);
      return registerPurchase(conn, session.businessId, body);
    });
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/fiscal/purchases");
  }
}
