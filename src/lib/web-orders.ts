import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { HttpError } from "./http";

/** Header con la llave compartida entre Ordina y la app web de Sandra Empanadas. */
export const WEB_ORDERS_SECRET_HEADER = "x-orders-webhook-secret";

/** Compara el header con WEB_ORDERS_SECRET en tiempo constante. */
export function webOrdersSecretMatches(request: Request): boolean {
  const expected = process.env.WEB_ORDERS_SECRET;
  if (!expected || expected.length < 16) throw new HttpError(503, "Falta WEB_ORDERS_SECRET (mínimo 16 caracteres) en las variables de Vercel.");
  const given = request.headers.get(WEB_ORDERS_SECRET_HEADER);
  if (!given) return false;
  const a = createHash("sha256").update(given, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}
