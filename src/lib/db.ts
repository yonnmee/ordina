import "server-only";
import mysql from "mysql2/promise";
import { ensureSchema } from "./schema";

declare global {
  var __ordinaPool: mysql.Pool | undefined;
}

function createPool(): mysql.Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL en las variables de entorno.");
  const pool = mysql.createPool({
    uri: url,
    ...tlsOptions(url),
    connectionLimit: 10,
    // Todo en UTC; la interfaz convierte a America/Santo_Domingo.
    timezone: "Z",
    // DATE (business_date) llega como texto "YYYY-MM-DD", sin corrimientos de zona.
    dateStrings: ["DATE"],
  });
  // Que MySQL también trabaje en UTC en cada conexión (TIMESTAMP se convierte según la sesión).
  pool.pool.on("connection", (conn) => {
    conn.query("SET time_zone = '+00:00'");
  });
  return pool;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

/**
 * Servicios en la nube como TiDB Cloud exigen conexión cifrada (TLS).
 * Si DATABASE_URL no trae ?ssl=... y el servidor no es local, se activa TLS verificando el certificado.
 * DATABASE_SSL=false lo desactiva (solo para redes privadas).
 */
function tlsOptions(url: string): { ssl?: mysql.SslOptions } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return {};
  }
  if (parsed.searchParams.has("ssl")) return {};
  if (process.env.DATABASE_SSL === "false") return {};
  if (process.env.DATABASE_SSL !== "true" && LOCAL_HOSTS.has(parsed.hostname)) return {};
  return { ssl: { minVersion: "TLSv1.2", rejectUnauthorized: true } };
}

export function getPool(): mysql.Pool {
  if (!globalThis.__ordinaPool) globalThis.__ordinaPool = createPool();
  return globalThis.__ordinaPool;
}

/** Pool listo para usar: la primera vez prepara las tablas que falten (ver schema.ts). */
export async function getDb(): Promise<mysql.Pool> {
  const pool = getPool();
  await ensureSchema(pool);
  return pool;
}

export async function withTransaction<T>(fn: (conn: mysql.PoolConnection) => Promise<T>): Promise<T> {
  const conn = await (await getDb()).getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback().catch(() => {});
    throw error;
  } finally {
    conn.release();
  }
}

export type Queryable = Pick<mysql.Pool, "query"> | Pick<mysql.PoolConnection, "query">;

export function num(value: unknown): number {
  if (value === null || value === undefined) return 0;
  return Number(value);
}

export function isDuplicateKey(error: unknown, key?: string): boolean {
  const e = error as { code?: string; sqlMessage?: string };
  return e?.code === "ER_DUP_ENTRY" && (!key || (e.sqlMessage ?? "").includes(key));
}
