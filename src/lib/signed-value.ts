import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { sessionSecret } from "./session-token";

/**
 * Datos firmados y con vencimiento para cookies cortas (HMAC con SESSION_SECRET). `kind` entra en la firma:
 * un valor hecho para una cosa no sirve para otra, y ninguno sirve como cookie de sesión.
 * Van firmados pero no cifrados: solo en cookies HttpOnly.
 */
const signature = (kind: string, body: string) => createHmac("sha256", sessionSecret()).update(`ordina:${kind}:${body}`).digest();

export function sealValue(kind: string, data: unknown, ttlSeconds: number): string {
  const body = Buffer.from(JSON.stringify({ data, exp: Date.now() + ttlSeconds * 1000 })).toString("base64url");
  return `${body}.${signature(kind, body).toString("base64url")}`;
}

export function openValue<T>(kind: string, value: string | undefined): T | null {
  const [body, mac] = value?.split(".") ?? [];
  if (!body || !mac) return null;
  const given = Buffer.from(mac, "base64url");
  const expected = signature(kind, body);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { data: T; exp: number };
  return parsed.exp > Date.now() ? parsed.data : null;
}
