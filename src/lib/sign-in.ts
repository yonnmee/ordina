import "server-only";
import { cookies } from "next/headers";
import { sessionFor } from "./accounts";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "./auth";

/** Abre la sesión de un usuario ya comprobado (contraseña, código por correo…): pone la cookie firmada. */
export async function startSession(userId: string): Promise<void> {
  const { businessId, role, sessionVersion } = await sessionFor(userId);
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(userId, businessId, role, sessionVersion), sessionCookieOptions());
}
