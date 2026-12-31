import "server-only";
import { HttpError, logServerError } from "./http";
import { clientIp } from "./request-info";

/**
 * Cloudflare Turnstile: comprueba que quien envía el formulario es una persona. El widget (components/turnstile.tsx)
 * entrega un token de un solo uso, y aquí se valida con Cloudflare: sin este paso el widget no protege nada.
 * https://developers.cloudflare.com/turnstile/get-started/server-side-validation/
 */
export type HumanAction = "login" | "register" | "recover" | "resend";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const MAX_TOKEN_LENGTH = 2048;
/** Las claves de prueba que publica Cloudflare; sus respuestas no traen `action`. */
const TEST_SECRET = /^[123]x0+AA$/;

let warned = false;

/**
 * Solo se activa con las DOS claves: con una sola nadie podría entrar. Sin ellas, en local los formularios funcionan
 * sin widget; en producción requireHuman los rechaza.
 */
function keys(): { siteKey: string; secret: string } | null {
  const siteKey = process.env.TURNSTILE_SITE_KEY?.trim();
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  const production = process.env.NODE_ENV === "production";
  if (siteKey && secret) {
    if (production && TEST_SECRET.test(secret) && !warned) {
      warned = true;
      console.error("[ordina] Turnstile usa claves de PRUEBA en producción: no protege los formularios.");
    }
    return { siteKey, secret };
  }
  if (!warned && (production || siteKey || secret)) {
    warned = true;
    console.error("[ordina] Turnstile está apagado y en producción nadie puede entrar con contraseña: faltan TURNSTILE_SITE_KEY o TURNSTILE_SECRET_KEY.");
  }
  return null;
}

/** Clave pública para el widget, o null si Turnstile está apagado. */
export function turnstileSiteKey(): string | null {
  return keys()?.siteKey ?? null;
}

/** Corta la solicitud si el token falta, no es válido, ya se usó o es de otro formulario. */
export async function requireHuman(request: Request, token: unknown, action: HumanAction): Promise<void> {
  const config = keys();
  if (!config) {
    if (process.env.NODE_ENV !== "production") return;
    throw new HttpError(503, "La verificación de seguridad no está disponible en este momento. Intenta más tarde.");
  }
  if (typeof token !== "string" || !token || token.length > MAX_TOKEN_LENGTH) {
    throw new HttpError(400, "Espera a que termine la verificación de seguridad e intenta de nuevo.");
  }
  let result: { success?: boolean; action?: string; "error-codes"?: string[] };
  try {
    const ip = clientIp(request);
    const res = await fetch(VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: config.secret, response: token, ...(ip ? { remoteip: ip } : {}) }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    result = (await res.json()) as typeof result;
  } catch (error) {
    logServerError("Turnstile", error);
    throw new HttpError(503, "No se pudo comprobar la verificación de seguridad. Intenta de nuevo en un momento.");
  }
  const rightForm = result.action === action || (!result.action && TEST_SECRET.test(config.secret));
  if (result.success === true && rightForm) return;
  const codes = result["error-codes"] ?? [];
  // Token vencido o repetido es normal; una clave secreta mala es un error de configuración que hay que ver en los logs.
  if (codes.some((c) => c.includes("secret"))) console.error(`[ordina] Turnstile rechazó TURNSTILE_SECRET_KEY: ${codes.join(", ")}`);
  throw new HttpError(403, "No se pudo comprobar que eres una persona. Intenta de nuevo.");
}
