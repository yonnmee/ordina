import { issueCode } from "@/lib/email-codes";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isEmail } from "@/lib/settings";
import { requireHuman } from "@/lib/turnstile";

/**
 * Recuperar contraseña, paso 1: si el correo tiene cuenta, le envía un código de 6 dígitos.
 * La respuesta es la misma si no tiene, para no revelar quién usa Ordina. Cuerpo: { email, turnstile_token }.
 */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const email = text(body.email, "el correo", { max: 254 })!.toLowerCase();
    if (!isEmail(email)) throw new HttpError(400, "Ese correo no es válido.");
    await requireHuman(request, body.turnstile_token, "recover");
    return Response.json(await issueCode(request, { purpose: "reset", email }), { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/auth/password/forgot");
  }
}
