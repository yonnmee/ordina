import "server-only";
import { HttpError, text } from "./http";

const CURRENCY_PATTERN = /^[^\s<>"'&\\]{1,8}$/;

/** Campos comunes del registro con correo y con Google: { full_name, business_name, currency_symbol? (por defecto RD$) }. */
export function businessFields(body: Record<string, unknown>): { fullName: string; businessName: string; currencySymbol: string } {
  const fullName = text(body.full_name, "tu nombre completo", { max: 120 })!;
  const businessName = text(body.business_name, "el nombre del negocio", { max: 120 })!;
  const currencySymbol = text(body.currency_symbol, "la moneda", { max: 8, required: false }) ?? "RD$";
  if (!CURRENCY_PATTERN.test(currencySymbol)) throw new HttpError(400, "La moneda no es válida (por ejemplo RD$, US$ o €).");
  return { fullName, businessName, currencySymbol };
}
