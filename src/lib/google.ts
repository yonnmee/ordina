import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { cookies } from "next/headers";
import { sessionCookieOptions } from "./auth";
import { notifyGoogleConnected } from "./auth-emails";
import { getDb, isDuplicateKey } from "./db";
import { tokenKeyId, verifyGoogleIdToken, type GoogleIdentity, type GoogleKey } from "./google-id-token";
import { requestOrigin } from "./request-info";
import { openValue, sealValue } from "./signed-value";

/**
 * "Continuar con Google": flujo de código de OpenID Connect en el servidor, con state, nonce y PKCE.
 * https://developers.google.com/identity/openid-connect/openid-connect
 *
 * Qué cuenta se abre (ver resolveGoogle):
 *  1. google_sub ya conectado → entra.
 *  2. El correo no tiene cuenta → falta el nombre del negocio (/register/google).
 *  3. El correo ya tiene cuenta → solo se conecta sola si las DOS partes probaron que el buzón es suyo: la cuenta confirmó
 *     su correo con un código y Google responde por ese correo. Si no, hay que entrar una vez con la contraseña
 *     (o recuperarla por correo). Así, quien se registró antes con un correo ajeno no comparte cuenta con su dueño.
 */
const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const CALLBACK_PATH = "/api/auth/google/callback";

const STATE_COOKIE = "ordina_google_state";
const STATE_TTL_SECONDS = 10 * 60;
const PENDING_COOKIE = "ordina_google";
const PENDING_TTL_SECONDS = 20 * 60;

type LoginState = { state: string; nonce: string; verifier: string; redirectUri: string };

function credentials(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** El botón solo aparece si están las dos claves. */
export function googleReady(): boolean {
  return credentials() !== null;
}

/** PUBLIC_APP_URL manda: Google exige que la dirección de vuelta sea exactamente la registrada. */
export function appOrigin(request: Request): string {
  return process.env.PUBLIC_APP_URL?.trim().replace(/\/+$/, "") || requestOrigin(request);
}

/** Guarda state, nonce y PKCE en una cookie corta y devuelve la dirección de Google. */
export async function beginGoogle(request: Request): Promise<string | null> {
  const google = credentials();
  if (!google) return null;
  const random = () => randomBytes(32).toString("base64url");
  const login: LoginState = { state: random(), nonce: random(), verifier: random(), redirectUri: `${appOrigin(request)}${CALLBACK_PATH}` };
  (await cookies()).set(STATE_COOKIE, sealValue(STATE_COOKIE, login, STATE_TTL_SECONDS), sessionCookieOptions(STATE_TTL_SECONDS));
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: google.clientId,
    redirect_uri: login.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: login.state,
    nonce: login.nonce,
    code_challenge: createHash("sha256").update(login.verifier).digest("base64url"),
    code_challenge_method: "S256",
    prompt: "select_account",
    hl: "es",
  }).toString();
  return url.toString();
}

/** Lee y borra la cookie del paso anterior. null si venció o si la vuelta no corresponde a este navegador. */
export async function takeLoginState(state: string | null): Promise<LoginState | null> {
  const jar = await cookies();
  const login = openValue<LoginState>(STATE_COOKIE, jar.get(STATE_COOKIE)?.value);
  jar.set(STATE_COOKIE, "", sessionCookieOptions(0));
  if (!login || !state) return null;
  const a = Buffer.from(login.state);
  const b = Buffer.from(state);
  return a.length === b.length && timingSafeEqual(a, b) ? login : null;
}

/** Cambia el código por el id_token (de servidor a servidor) y lo comprueba. */
export async function googleIdentity(code: string, login: LoginState): Promise<GoogleIdentity> {
  const google = credentials();
  if (!google) throw new Error("Faltan GOOGLE_CLIENT_ID o GOOGLE_CLIENT_SECRET.");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: google.clientId,
      client_secret: google.clientSecret,
      redirect_uri: login.redirectUri,
      code_verifier: login.verifier,
    }).toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as { id_token?: unknown; error?: unknown };
  if (!res.ok || typeof data.id_token !== "string") throw new Error(`Google respondió ${res.status} (${String(data.error ?? "sin detalle").slice(0, 80)})`);
  const keys = await googleKeys(tokenKeyId(data.id_token));
  return verifyGoogleIdToken(data.id_token, keys, { clientId: google.clientId, nonce: login.nonce });
}

let cachedKeys: { keys: GoogleKey[]; until: number } | null = null;

/** Llaves públicas de Google, guardadas lo que indica Cache-Control. Si llega un kid nuevo, se piden otra vez. */
async function googleKeys(kid: string | null): Promise<GoogleKey[]> {
  if (cachedKeys && cachedKeys.until > Date.now() && cachedKeys.keys.some((k) => k.kid === kid)) return cachedKeys.keys;
  const res = await fetch(KEYS_URL, { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`No se pudieron leer las llaves de Google (${res.status})`);
  const { keys } = (await res.json()) as { keys: GoogleKey[] };
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 0);
  cachedKeys = { keys, until: Date.now() + maxAge * 1000 };
  return keys;
}

export type GoogleOutcome = { kind: "enter"; userId: string } | { kind: "register" } | { kind: "connect" } | { kind: "other-account" };

/** Decide qué hacer con una identidad ya comprobada. */
export async function resolveGoogle(identity: GoogleIdentity): Promise<GoogleOutcome> {
  const db = await getDb();
  const [known] = await db.query<RowDataPacket[]>(`SELECT id FROM users WHERE google_sub = ? LIMIT 1`, [identity.sub]);
  if (known[0]) return { kind: "enter", userId: String(known[0].id) };

  const [rows] = await db.query<RowDataPacket[]>(`SELECT id, email, google_sub, email_verified_at FROM users WHERE email = ? LIMIT 1`, [identity.email]);
  const user = rows[0];
  if (!user) return { kind: "register" };
  // La base compara sin acentos; aquí el correo tiene que ser exactamente el mismo.
  if (user.google_sub || String(user.email).toLowerCase() !== identity.email) return { kind: "other-account" };
  if (user.email_verified_at && identity.authoritative) {
    return (await connectGoogle(String(user.id), identity)) ? { kind: "enter", userId: String(user.id) } : { kind: "other-account" };
  }
  return { kind: "connect" };
}

/** Conecta Google a una cuenta que no lo tenía. false si ya tenía otro o si ese Google es de otra cuenta. */
async function connectGoogle(userId: string, identity: GoogleIdentity): Promise<boolean> {
  try {
    const [res] = await (await getDb()).query<ResultSetHeader>(`UPDATE users SET google_sub = ? WHERE id = ? AND google_sub IS NULL`, [identity.sub, userId]);
    if (res.affectedRows !== 1) return false;
  } catch (error) {
    if (isDuplicateKey(error)) return false;
    throw error;
  }
  notifyGoogleConnected(identity.email);
  return true;
}

/** Identidad de Google a la espera de un paso más: el nombre del negocio o la contraseña de la cuenta que ya existe. */
export async function savePendingGoogle(identity: GoogleIdentity): Promise<void> {
  (await cookies()).set(PENDING_COOKIE, sealValue(PENDING_COOKIE, identity, PENDING_TTL_SECONDS), sessionCookieOptions(PENDING_TTL_SECONDS));
}

export async function pendingGoogle(): Promise<GoogleIdentity | null> {
  return openValue<GoogleIdentity>(PENDING_COOKIE, (await cookies()).get(PENDING_COOKIE)?.value);
}

export async function clearPendingGoogle(): Promise<void> {
  const jar = await cookies();
  if (jar.has(PENDING_COOKIE)) jar.set(PENDING_COOKIE, "", sessionCookieOptions(0));
}

/**
 * Después de entrar con contraseña o de recuperarla: si este navegador venía de "Continuar con Google" con el correo
 * de esta misma cuenta, la conecta. Cualquier otro caso solo borra lo pendiente.
 */
export async function connectPendingGoogle(userId: string): Promise<void> {
  const identity = await pendingGoogle();
  await clearPendingGoogle();
  if (!identity) return;
  const [rows] = await (await getDb()).query<RowDataPacket[]>(`SELECT email FROM users WHERE id = ?`, [userId]);
  if (rows[0] && String(rows[0].email).toLowerCase() === identity.email) await connectGoogle(userId, identity);
}
