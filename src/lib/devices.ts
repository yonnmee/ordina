import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { cookies } from "next/headers";
import { getDb } from "./db";
import { deviceLabel } from "./device-label";
import { emailReady } from "./email";
import { sessionSecret } from "./session-token";

/**
 * Dispositivos de confianza. Un dispositivo es un navegador donde ya se entró con un código del correo: su cookie
 * `ordina_device` lleva su id y un secreto al azar (en la base solo queda un HMAC del secreto). Entrar con contraseña
 * desde un navegador sin esa cookie pide un código por correo. Cada sesión lleva el id de su dispositivo (`did`), y al
 * cerrar un dispositivo desde Ajustes esa sesión deja de servir en la siguiente solicitud.
 */
export const DEVICE_COOKIE = "ordina_device";
const DEVICE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;
const SHAPE = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{20,64})$/;

const hashSecret = (id: string, secret: string) => createHmac("sha256", sessionSecret()).update(`device:${id}:${secret}`).digest("hex");

/**
 * ¿Se pide el código al entrar desde un dispositivo nuevo? Se apaga con ORDINA_LOGIN_CODE=off (por si el correo falla y
 * los dueños se quedan fuera). Sin RESEND_API_KEY tampoco se pide, porque no habría cómo enviarlo.
 */
export function loginCodeEnabled(): boolean {
  if (process.env.ORDINA_LOGIN_CODE?.trim().toLowerCase() === "off") return false;
  if (emailReady() || process.env.NODE_ENV === "development") return true;
  console.error("[ordina] Falta RESEND_API_KEY: no se pide el código al entrar desde un dispositivo nuevo.");
  return false;
}

/** El id del dispositivo de este navegador si es de ese usuario, su secreto coincide y no se cerró; si no, null. */
export async function trustedDevice(userId: string): Promise<string | null> {
  const match = SHAPE.exec((await cookies()).get(DEVICE_COOKIE)?.value ?? "");
  if (!match) return null;
  const [id, secret] = [match[1], match[2]];
  const [rows] = await (await getDb()).query<RowDataPacket[]>(
    `SELECT secret_hash FROM auth_devices WHERE id = ? AND user_id = ? AND revoked_at IS NULL LIMIT 1`,
    [id, userId],
  );
  if (!rows[0]) return null;
  const expected = Buffer.from(String(rows[0].secret_hash));
  const actual = Buffer.from(hashSecret(id, secret));
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? id : null;
}

/** Registra este navegador como dispositivo del usuario y le pone su cookie. Devuelve el id. */
export async function registerDevice(userId: string, userAgent: string | null): Promise<string> {
  const db = await getDb();
  const id = crypto.randomUUID();
  const secret = randomBytes(24).toString("base64url");
  // De paso, se limpian los cerrados hace más de un mes y los que nadie usa hace más de trece meses.
  await db.query(
    `DELETE FROM auth_devices WHERE revoked_at < UTC_TIMESTAMP() - INTERVAL 30 DAY OR last_seen_at < UTC_TIMESTAMP() - INTERVAL 13 MONTH`,
  );
  await db.query(`INSERT INTO auth_devices (id, user_id, secret_hash, label) VALUES (?, ?, ?, ?)`, [id, userId, hashSecret(id, secret), deviceLabel(userAgent)]);
  (await cookies()).set(DEVICE_COOKIE, `${id}.${secret}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: DEVICE_MAX_AGE_SECONDS,
  });
  return id;
}

export type DeviceRow = { id: string; label: string; created_at: string; last_seen_at: string };

export async function listDevices(userId: string): Promise<DeviceRow[]> {
  const [rows] = await (await getDb()).query<RowDataPacket[]>(
    `SELECT id, label, DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%sZ') AS created_at, DATE_FORMAT(last_seen_at, '%Y-%m-%dT%H:%i:%sZ') AS last_seen_at
       FROM auth_devices WHERE user_id = ? AND revoked_at IS NULL ORDER BY last_seen_at DESC LIMIT 50`,
    [userId],
  );
  return rows.map((r) => ({ id: String(r.id), label: String(r.label), created_at: String(r.created_at), last_seen_at: String(r.last_seen_at) }));
}

/** Cierra UN dispositivo de este usuario. false si no existía, era de otro o ya estaba cerrado. */
export async function revokeDevice(userId: string, deviceId: string): Promise<boolean> {
  const [res] = await (await getDb()).query<ResultSetHeader>(
    `UPDATE auth_devices SET revoked_at = UTC_TIMESTAMP() WHERE id = ? AND user_id = ? AND revoked_at IS NULL`,
    [deviceId, userId],
  );
  return res.affectedRows === 1;
}

declare global {
  var __ordinaDeviceSeen: Map<string, number> | undefined;
}
const TOUCH_EVERY_MS = 10 * 60_000;

/** Anota que el dispositivo se usó, como mucho una vez cada 10 minutos por proceso, para no escribir en cada solicitud. */
export async function touchDevice(deviceId: string): Promise<void> {
  const seen = (globalThis.__ordinaDeviceSeen ??= new Map());
  if (Date.now() - (seen.get(deviceId) ?? 0) < TOUCH_EVERY_MS) return;
  if (seen.size > 5_000) seen.clear();
  seen.set(deviceId, Date.now());
  await (await getDb()).query(`UPDATE auth_devices SET last_seen_at = UTC_TIMESTAMP() WHERE id = ? AND revoked_at IS NULL`, [deviceId]);
}
