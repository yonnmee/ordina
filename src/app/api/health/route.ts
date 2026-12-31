import { availableParallelism, freemem, loadavg, totalmem } from "node:os";
import { MANAGER_ROLES, requireRole, signedSession } from "@/lib/auth";
import { getDb, getPool } from "@/lib/db";
import { describeServerError, errorDetails, handleError, HttpError, logServerError } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * En producción responde solo { status }, sin sesión: 200 si la base contesta y 503 si no. El detalle queda en los logs.
 *
 * En local, diagnóstico para el administrador: qué versión del código está publicada en el servidor
 * y si la base de datos responde. No muestra DATABASE_URL ni contraseñas.
 * db.latency_ms es la ida y vuelta de una consulta mínima: 1 a 3 ms si la app y la base están en la misma región de Azure;
 * decenas de ms si están lejos, y eso lo paga cada consulta de cada pantalla.
 */
export async function GET(request: Request) {
  if (process.env.NODE_ENV === "production") return publicStatus();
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
  const mb = (bytes: number) => Math.round(bytes / 1024 / 1024);
  const server = { cpus: availableParallelism(), load: loadavg().map((n) => Number(n.toFixed(2))), memory_mb: { free: mb(freemem()), total: mb(totalmem()) } };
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
    db.latency_ms = await queryLatency();
    await getDb(); // prepara tablas (schema.ts)
    db.schema = "ok";
    return Response.json({ ok: true, version, server, db }, { headers });
  } catch (error) {
    logServerError("GET /api/health", error);
    return Response.json(
      { ok: false, version, server, db, error: describeServerError(error), detail: errorDetails(error) },
      { status: 500, headers },
    );
  }
}

async function publicStatus(): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    await getPool().query("SELECT 1");
    return Response.json({ status: "ok" }, { headers });
  } catch (error) {
    logServerError("GET /api/health", error);
    return Response.json({ status: "error" }, { status: 503, headers });
  }
}

/** La mejor de cinco consultas seguidas, ya con la conexión abierta: mide la red, no el arranque. */
async function queryLatency(): Promise<number> {
  let best = Infinity;
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    await getPool().query("SELECT 1");
    best = Math.min(best, performance.now() - start);
  }
  return Number(best.toFixed(1));
}
