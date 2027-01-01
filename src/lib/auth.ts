import "server-only";
import { activeMembership } from "./accounts";
import { touchDevice } from "./devices";
import { logServerError } from "./http";
import { HttpError } from "./http";
import { ROLES, signSession, verifySession, type Role, type SessionPayload } from "./session-token";

export const SESSION_COOKIE = "ordina_session";
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 días

export type { Role };

/** Datos de quien hace la solicitud. businessId sale SOLO de la cookie firmada; el rol, de la base. */
/** deviceId es null en las sesiones abiertas antes de existir los dispositivos: solo «Cerrar todas las sesiones» las cierra. */
export type BusinessSession = { userId: string; businessId: string; role: Role; deviceId: string | null };

export function createSessionToken(userId: string, businessId: string, role: Role, sessionVersion: number, deviceId: string): Promise<string> {
  return signSession({ uid: userId, bid: businessId, role, sv: sessionVersion, did: deviceId }, SESSION_TTL_SECONDS);
}

/** HttpOnly + Secure (en producción) + SameSite=Lax. */
export function sessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export function toBusinessSession(payload: SessionPayload | null): BusinessSession | null {
  return payload && ROLES.includes(payload.role) ? { userId: payload.uid, businessId: payload.bid, role: payload.role, deviceId: payload.did ?? null } : null;
}

/**
 * La firma de la cookie dice quién es; esto comprueba en la base, en CADA solicitud, que siga valiendo: que el negocio
 * esté activo, que la persona siga en él, que sus sesiones no se hayan cerrado (users.session_version sube al cambiar la
 * contraseña y con «Cerrar todas las sesiones») y que su dispositivo no se haya cerrado desde Ajustes. El rol es el que tiene ahora, no el que tenía al entrar.
 * Es una consulta por llaves únicas y no se guarda en memoria: quitar un permiso vale desde la siguiente solicitud.
 */
export async function currentSession(payload: SessionPayload | null): Promise<BusinessSession | null> {
  const session = toBusinessSession(payload);
  if (!session || !payload) return null;
  const member = await activeMembership(session.userId, session.businessId, session.deviceId);
  if (!member || member.sessionVersion !== payload.sv) return null;
  if (session.deviceId) touchDevice(session.deviceId).catch((error) => logServerError("dispositivo: última vez usado", error));
  return { ...session, role: member.role };
}

/** Solo comprueba la firma, sin tocar la base de datos. Es para /api/health, que tiene que responder aunque la base esté caída. */
export async function signedSession(request: Request): Promise<BusinessSession | null> {
  return toBusinessSession(await verifySession(readCookie(request, SESSION_COOKIE)));
}

export async function getSession(request: Request): Promise<BusinessSession | null> {
  return currentSession(await verifySession(readCookie(request, SESSION_COOKIE)));
}

/**
 * Úsalo al inicio de toda ruta privada, dentro del try:
 *   const { businessId } = await requireBusinessSession(request);
 * El negocio sale de la cookie verificada, nunca del cuerpo ni de la URL.
 */
export async function requireBusinessSession(request: Request): Promise<BusinessSession> {
  const session = await getSession(request);
  if (!session) throw new HttpError(401, "Sesión no iniciada o vencida.");
  return session;
}

/** Solo los roles indicados pasan (por ejemplo, MANAGER_ROLES para cambiar el catálogo). */
export function requireRole(session: BusinessSession, roles: readonly Role[]): void {
  if (!roles.includes(session.role)) throw new HttpError(403, "Tu rol no tiene permiso para hacer esto.");
}

export const MANAGER_ROLES: readonly Role[] = ["OWNER", "ADMIN"];
