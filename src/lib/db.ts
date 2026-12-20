import "server-only";
import mysql from "mysql2/promise";

declare global {
  var __ordinaPool: mysql.Pool | undefined;
}

function createPool(): mysql.Pool {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL en las variables de entorno.");
  const pool = mysql.createPool({
    uri: url,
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

export function getPool(): mysql.Pool {
  if (!globalThis.__ordinaPool) globalThis.__ordinaPool = createPool();
  return globalThis.__ordinaPool;
}

export async function withTransaction<T>(fn: (conn: mysql.PoolConnection) => Promise<T>): Promise<T> {
  const conn = await getPool().getConnection();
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
