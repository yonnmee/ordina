import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { listAudit } from "@/lib/audit";
import { getDb } from "@/lib/db";
import { handleError } from "@/lib/http";

const PAGE = 30;

/** Historial de actividad del negocio, lo más reciente primero. Solo OWNER y ADMIN. Parámetro: ?offset=0 (de 30 en 30). */
export async function GET(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const offset = Math.min(Math.max(Number.parseInt(new URL(request.url).searchParams.get("offset") ?? "0", 10) || 0, 0), 5_000);
    // Se pide una de más para saber si quedan.
    const rows = await listAudit(await getDb(), session.businessId, { limit: PAGE + 1, offset });
    return Response.json({ entries: rows.slice(0, PAGE), more: rows.length > PAGE }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleError(error, "GET /api/audit");
  }
}
