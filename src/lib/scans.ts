import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { networkInterfaces } from "node:os";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { Queryable } from "./db";
import type { ScanResult, ScanSessionState, ScanStatus, ScanTarget } from "./scan-types";

/**
 * Sesiones de "subir desde el teléfono": la computadora crea una sesión y muestra un QR con un enlace
 * de un solo uso (/subir/<token>). El teléfono sube la foto sin iniciar sesión; el token (32 bytes al azar,
 * guardado solo como hash SHA-256) es la llave, vence en 20 minutos y admite pocos intentos.
 */
export const SCAN_SESSION_MINUTES = 20;
const MAX_ATTEMPTS = 4;

export const DOCUMENT_SCANS_TABLE = `CREATE TABLE IF NOT EXISTS document_scans (
    id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
    business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    created_by CHAR(36) COLLATE utf8mb4_bin NULL,
    target VARCHAR(20) NOT NULL,
    token_hash CHAR(64) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'waiting',
    attempts INT NOT NULL DEFAULT 0,
    file_name VARCHAR(200) NULL,
    result_json MEDIUMTEXT NULL,
    error VARCHAR(255) NULL,
    expires_at DATETIME NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_document_scans_token (token_hash),
    INDEX idx_document_scans_business (business_id, created_at),
    CONSTRAINT fk_document_scans_business FOREIGN KEY (business_id) REFERENCES businesses(id)
  ) ENGINE=InnoDB`;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export function isScanToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}

export async function createScanSession(
  db: Queryable,
  businessId: string,
  userId: string,
  target: ScanTarget,
): Promise<{ id: string; token: string; expires_at: string }> {
  const id = crypto.randomUUID();
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SCAN_SESSION_MINUTES * 60_000);
  // Limpieza de paso: las sesiones vencidas hace más de un día no sirven para nada.
  await db.query(`DELETE FROM document_scans WHERE business_id = ? AND expires_at < UTC_TIMESTAMP() - INTERVAL 1 DAY`, [businessId]);
  await db.query(
    `INSERT INTO document_scans (id, business_id, created_by, target, token_hash, status, expires_at) VALUES (?, ?, ?, ?, ?, 'waiting', ?)`,
    [id, businessId, userId, target, hashToken(token), expires],
  );
  return { id, token, expires_at: expires.toISOString() };
}

function toState(r: RowDataPacket): ScanSessionState {
  const expiresAt = r.expires_at instanceof Date ? r.expires_at : new Date(`${String(r.expires_at).replace(" ", "T")}Z`);
  let status = String(r.status) as ScanStatus;
  if ((status === "waiting" || status === "failed") && expiresAt.getTime() < Date.now()) status = "expired";
  let result: ScanResult | null = null;
  if (r.result_json) {
    try {
      result = JSON.parse(String(r.result_json)) as ScanResult;
    } catch {
      result = null;
    }
  }
  return {
    id: String(r.id),
    target: r.target as ScanTarget,
    status,
    file_name: r.file_name ?? null,
    error: r.error ?? null,
    result,
    expires_at: expiresAt.toISOString(),
  };
}

export async function getScanSession(db: Queryable, businessId: string, id: string): Promise<ScanSessionState | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, target, status, file_name, error, result_json, expires_at FROM document_scans WHERE id = ? AND business_id = ?`,
    [id, businessId],
  );
  return rows[0] ? toState(rows[0]) : null;
}

/** Datos públicos para la página del teléfono (sin el resultado). */
export async function findScanByToken(
  db: Queryable,
  token: string,
): Promise<{ id: string; businessId: string; businessName: string; target: ScanTarget; status: ScanStatus } | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT s.id, s.business_id, s.target, s.status, s.expires_at, s.attempts, b.name AS business_name
       FROM document_scans s JOIN businesses b ON b.id = s.business_id
      WHERE s.token_hash = ?`,
    [hashToken(token)],
  );
  const r = rows[0];
  if (!r) return null;
  const state = toState(r);
  const status = (state.status === "waiting" || state.status === "failed") && Number(r.attempts) >= MAX_ATTEMPTS ? "expired" : state.status;
  return { id: state.id, businessId: String(r.business_id), businessName: String(r.business_name), target: state.target, status };
}

/** Marca la sesión como "leyendo" solo si sigue abierta (evita dos subidas a la vez con el mismo enlace). */
export async function claimScanSession(db: Queryable, id: string, fileName: string | null): Promise<boolean> {
  const [res] = await db.query<ResultSetHeader>(
    `UPDATE document_scans SET status = 'processing', attempts = attempts + 1, file_name = ?, error = NULL
      WHERE id = ? AND status IN ('waiting', 'failed') AND attempts < ? AND expires_at > UTC_TIMESTAMP()`,
    [fileName, id, MAX_ATTEMPTS],
  );
  return res.affectedRows === 1;
}

export async function finishScanSession(db: Queryable, id: string, outcome: { result: ScanResult } | { error: string }): Promise<void> {
  if ("result" in outcome) {
    await db.query(`UPDATE document_scans SET status = 'done', result_json = ?, error = NULL WHERE id = ?`, [JSON.stringify(outcome.result), id]);
  } else {
    await db.query(`UPDATE document_scans SET status = 'failed', error = ? WHERE id = ?`, [outcome.error.slice(0, 255), id]);
  }
}

/** La computadora ya tomó el resultado: se cierra la sesión para que el enlace no sirva más. */
export async function closeScanSession(db: Queryable, businessId: string, id: string): Promise<void> {
  await db.query(`UPDATE document_scans SET expires_at = UTC_TIMESTAMP(), result_json = NULL WHERE id = ? AND business_id = ?`, [id, businessId]);
}

const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * Dirección que abrirá el teléfono. PUBLIC_APP_URL manda si existe (producción, túneles).
 * En desarrollo, "localhost" no sirve en el teléfono: se usa la IP de la computadora en la red local.
 */
export function publicBaseUrl(request: Request): { url: string; lanFallback: boolean } {
  const configured = process.env.PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (configured) return { url: configured, lanFallback: false };
  // Detrás de Cloudflare y Azure estos encabezados pueden traer varios valores ("a, b"): vale el primero.
  const first = (name: string) => request.headers.get(name)?.split(",")[0]?.trim() || null;
  const host = first("x-forwarded-host") ?? first("host") ?? "localhost:3000";
  const proto = first("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
  const [hostname, port] = splitHost(host);
  if (LOCAL.has(hostname)) {
    const ip = lanAddress();
    if (ip) return { url: `${proto}://${ip}${port ? `:${port}` : ""}`, lanFallback: true };
  }
  return { url: `${proto}://${host}`, lanFallback: false };
}

function splitHost(host: string): [string, string | null] {
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    return [host.slice(0, end + 1), host.slice(end + 2) || null];
  }
  const [h, p] = host.split(":");
  return [h, p ?? null];
}

/** Primera IPv4 privada de la máquina (192.168.x.x, 10.x.x.x o 172.16-31.x.x). */
export function lanAddress(): string | null {
  const candidates: string[] = [];
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === "IPv4" && !a.internal) candidates.push(a.address);
    }
  }
  const isPrivate = (ip: string) => /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
  return candidates.find((ip) => ip.startsWith("192.168.")) ?? candidates.find(isPrivate) ?? null;
}
