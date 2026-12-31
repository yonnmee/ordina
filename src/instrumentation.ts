import { sessionSecret } from "@/lib/session-token";

/** Se corre una vez al arrancar el servidor: sin un secreto seguro para firmar las sesiones, Ordina no arranca. */
export function register() {
  sessionSecret();
}
