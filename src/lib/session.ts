import "server-only";
import { cookies } from "next/headers";
import { currentSession, SESSION_COOKIE, type BusinessSession } from "./auth";
import { verifySession } from "./session-token";

/** Para pantallas (componentes de servidor): la sesión de la cookie, o null. */
export async function pageSession(): Promise<BusinessSession | null> {
  return currentSession(await verifySession((await cookies()).get(SESSION_COOKIE)?.value));
}
