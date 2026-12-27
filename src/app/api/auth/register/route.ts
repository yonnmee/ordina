import { requireAuthEmail } from "@/lib/auth-emails";
import { issueCode } from "@/lib/email-codes";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { hashPassword, newPassword } from "@/lib/password";
import { isEmail } from "@/lib/settings";

const CURRENCY_PATTERN = /^[^\s<>"'&\\]{1,8}$/;

/**
 * Registro, paso 1: guarda los datos pendientes y envía un código de 6 dígitos al correo. Todavía no crea la cuenta;
 * eso pasa en POST /api/auth/register/verify. La respuesta es la misma si el correo ya tiene cuenta (se le avisa por correo).
 * Cuerpo: { full_name, business_name, email, password (mínimo 8), currency_symbol? (por defecto RD$) }
 */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const fullName = text(body.full_name, "tu nombre completo", { max: 120 })!;
    const businessName = text(body.business_name, "el nombre del negocio", { max: 120 })!;
    const email = text(body.email, "el correo", { max: 254 })!.toLowerCase();
    if (!isEmail(email)) throw new HttpError(400, "Ese correo no es válido.");
    const password = newPassword(body.password);
    const currencySymbol = text(body.currency_symbol, "la moneda", { max: 8, required: false }) ?? "RD$";
    if (!CURRENCY_PATTERN.test(currencySymbol)) throw new HttpError(400, "La moneda no es válida (por ejemplo RD$, US$ o €).");
    requireAuthEmail();
    const issued = await issueCode(request, {
      purpose: "register",
      email,
      registration: { fullName, businessName, currencySymbol, passwordHash: await hashPassword(password) },
    });
    return Response.json(issued, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/auth/register");
  }
}
