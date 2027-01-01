// Token de sesión firmado (JWT HS256) con Web Crypto: funciona en el proxy (antes Middleware) y en rutas Node.
// No importa "server-only" a propósito: lo usa src/proxy.ts.

export const ROLES = ["OWNER", "ADMIN", "CASHIER"] as const;
export type Role = (typeof ROLES)[number];

/**
 * uid = usuario, bid = negocio activo, role = rol en ese negocio, sv = versión de sesión del usuario
 * (users.session_version; las cookies de antes no la traen y valen como 0), did = dispositivo (auth_devices; las cookies de
 * antes no lo traen y no se pueden cerrar una por una, solo con «Cerrar todas las sesiones»).
 */
export type SessionPayload = { uid: string; bid: string; role: Role; sv: number; exp: number; did?: string };

const encoder = new TextEncoder();

const MIN_SECRET_LENGTH = 32;

/** Clave de las sesiones. No hay valor por defecto: si falta o es corta, lanza un error y no se firma nada. */
export function sessionSecret(): string {
  const value = process.env.SESSION_SECRET ?? process.env.ADMIN_SESSION_SECRET;
  if (!value || value.trim().length < MIN_SECRET_LENGTH) {
    throw new Error(`SESSION_SECRET falta o es muy corto (mínimo ${MIN_SECRET_LENGTH} caracteres).`);
  }
  return value;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function hmacKey(usage: "sign" | "verify"): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(sessionSecret()), { name: "HMAC", hash: "SHA-256" }, false, [usage]);
}

const HEADER = toBase64Url(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));

export async function signSession(
  data: { uid: string; bid: string; role: Role; sv: number; did?: string },
  ttlSeconds: number,
  now = Date.now(),
): Promise<string> {
  const payload: SessionPayload = { ...data, exp: Math.floor(now / 1000) + ttlSeconds };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign("HMAC", await hmacKey("sign"), encoder.encode(`${HEADER}.${body}`));
  return `${HEADER}.${body}.${toBase64Url(new Uint8Array(signature))}`;
}

/** Devuelve los datos de la sesión si la firma es válida y no venció; si no, null. */
export async function verifySession(token: string | undefined | null, now = Date.now()): Promise<SessionPayload | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== HEADER) return null;
  try {
    const valid = await crypto.subtle.verify(
      "HMAC",
      await hmacKey("verify"),
      fromBase64Url(parts[2]),
      encoder.encode(`${parts[0]}.${parts[1]}`),
    );
    if (!valid) return null;
    const data = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1]))) as Partial<SessionPayload>;
    if (
      typeof data.uid !== "string" ||
      typeof data.bid !== "string" ||
      !ROLES.includes(data.role as Role) ||
      typeof data.exp !== "number" ||
      (data.sv !== undefined && typeof data.sv !== "number") ||
      (data.did !== undefined && (typeof data.did !== "string" || data.did.length > 40)) ||
      data.exp * 1000 <= now
    ) {
      return null;
    }
    return { ...data, sv: data.sv ?? 0 } as SessionPayload;
  } catch {
    return null;
  }
}
