import { cookies } from "next/headers";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { createAccount } from "@/lib/business";
import { getDb } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isEmail } from "@/lib/settings";

const CURRENCY_PATTERN = /^[^\s<>"'&\\]{1,8}$/;

/**
 * Registro: crea usuario + negocio + membresía OWNER en una transacción, inicia sesión y manda al dashboard.
 * Cuerpo: { full_name, business_name, email, password (mínimo 8), currency_symbol? (por defecto RD$) }
 */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const fullName = text(body.full_name, "tu nombre completo", { max: 120 })!;
    const businessName = text(body.business_name, "el nombre del negocio", { max: 120 })!;
    const email = text(body.email, "el correo", { max: 254 })!.toLowerCase();
    if (!isEmail(email)) throw new HttpError(400, "Ese correo no es válido.");
    const password = typeof body.password === "string" ? body.password : "";
    if (password.length < 8) throw new HttpError(400, "La contraseña debe tener al menos 8 caracteres.");
    if (password.length > 200) throw new HttpError(400, "La contraseña es muy larga (máximo 200 caracteres).");
    const currency = text(body.currency_symbol, "la moneda", { max: 8, required: false }) ?? "RD$";
    if (!CURRENCY_PATTERN.test(currency)) throw new HttpError(400, "La moneda no es válida (por ejemplo RD$, US$ o €).");
    await getDb();
    const account = await createAccount({ fullName, businessName, email, password, currencySymbol: currency });
    (await cookies()).set(SESSION_COOKIE, await createSessionToken(account.userId, account.businessId, account.role), sessionCookieOptions());
    return Response.json({ ok: true, redirect: "/dashboard" }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/auth/register");
  }
}
