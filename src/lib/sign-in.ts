import "server-only";
import { cookies, headers } from "next/headers";
import { sessionFor } from "./accounts";
import { notifyNewDevice } from "./auth-emails";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "./auth";
import { registerDevice, trustedDevice } from "./devices";
import { deviceLabel } from "./device-label";

/**
 * Abre la sesión de un usuario ya comprobado (contraseña + código, Google…): pone la cookie firmada, ligada al dispositivo
 * de este navegador. Si el navegador no estaba registrado se registra, y con `notifyNew` se avisa por correo al dueño.
 */
export async function startSession(userId: string, { notifyNew = false }: { notifyNew?: boolean } = {}): Promise<void> {
  const { businessId, role, sessionVersion, email } = await sessionFor(userId);
  const known = await trustedDevice(userId);
  const userAgent = (await headers()).get("user-agent");
  const deviceId = known ?? (await registerDevice(userId, userAgent));
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(userId, businessId, role, sessionVersion, deviceId), sessionCookieOptions());
  if (!known && notifyNew) notifyNewDevice(email, deviceLabel(userAgent));
}
