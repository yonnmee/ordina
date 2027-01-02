import { recordAudit } from "@/lib/audit";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { handleError } from "@/lib/http";
import { getIntegration, rotateIntegration } from "@/lib/integrations";
import { getSettings, saveSetting } from "@/lib/settings";

/** Llave pública (api_key) de los pedidos web del negocio. El secreto no se puede volver a ver. */
export async function GET(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    return Response.json({ integration: await getIntegration(await getDb(), session.businessId) });
  } catch (error) {
    return handleError(error, "GET /api/business/integration");
  }
}

/** Genera la llave y el secreto del negocio (o los cambia: la llave anterior deja de servir). El secreto sale UNA vez. */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const db = await getDb();
    const keys = await rotateIntegration(db, session.businessId);
    // Los pedidos de la app web entran por el canal "app": se activa para este negocio.
    const channels = new Set((await getSettings(db, session.businessId)).active_channels);
    channels.add("app");
    await saveSetting(db, session.businessId, "active_channels", [...channels].join(","));
    await recordAudit(session, "integration.keys", { entity: "integration" });
    return Response.json({ ...keys, created_at: new Date().toISOString() }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleError(error, "POST /api/business/integration");
  }
}
