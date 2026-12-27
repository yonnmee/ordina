import { MANAGER_ROLES, requireRole, signedSession } from "@/lib/auth";
import { getDb, getPool } from "@/lib/db";
import { describeServerError, errorDetails, handleError, HttpError, logServerError } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * Diagnóstico para el administrador: qué versión del código está publicada en el servidor
 * y si la base de datos responde. No muestra DATABASE_URL ni contraseñas.
 */
export async function GET(request: Request) {
  try {
    const session = await signedSession(request);
    if (!session) throw new HttpError(401, "Sesión no iniciada o vencida.");
    requireRole(session, MANAGER_ROLES);
  } catch (error) {
    return handleError(error, "GET /api/health");
  }
  const version = {
    commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
    branch: process.env.VERCEL_GIT_COMMIT_REF ?? null,
    env: process.env.VERCEL_ENV ?? null,
  };
  const headers = { "Cache-Control": "no-store" };
  const db: Record<string, unknown> = {};
  try {
    const [rows] = await getPool().query("SELECT VERSION() AS version, DATABASE() AS db");
    const [tls] = await getPool().query("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
    const row = (rows as { version: string; db: string }[])[0];
    db.connected = true;
    db.server = row?.version;
    db.database = row?.db;
    db.tls = (tls as { Value?: string }[])[0]?.Value || "sin cifrar";
    await getDb(); // prepara tablas (schema.ts)
    db.schema = "ok";
    return Response.json({ ok: true, version, db }, { headers });
  } catch (error) {
    logServerError("GET /api/health", error);
    return Response.json(
      { ok: false, version, db, error: describeServerError(error), detail: errorDetails(error) },
      { status: 500, headers },
    );
  }
}
