import { requireAuthEmail } from "@/lib/auth-emails";
import { issueCode } from "@/lib/email-codes";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { hashPassword, newPassword } from "@/lib/password";
import { businessFields } from "@/lib/registration";
import { isEmail } from "@/lib/settings";
import { requireHuman } from "@/lib/turnstile";

/**
 * Registro, paso 1: guarda los datos pendientes y envía un código de 6 dígitos al correo. Todavía no crea la cuenta;
 * eso pasa en POST /api/auth/register/verify. La respuesta es la misma si el correo ya tiene cuenta (se le avisa por correo).
 * Cuerpo: { full_name, business_name, email, password (mínimo 8), currency_symbol? (por defecto RD$), turnstile_token }
 */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const fields = businessFields(body);
    const email = text(body.email, "el correo", { max: 254 })!.toLowerCase();
    if (!isEmail(email)) throw new HttpError(400, "Ese correo no es válido.");
    const password = newPassword(body.password, [email, fields.fullName, fields.businessName]);
    requireAuthEmail();
    await requireHuman(request, body.turnstile_token, "register");
    const issued = await issueCode(request, {
      purpose: "register",
      email,
      registration: { ...fields, passwordHash: await hashPassword(password) },
    });
    return Response.json(issued, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/auth/register");
  }
}
