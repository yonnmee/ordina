import { accountEmail, authenticate } from "@/lib/accounts";
import { loginCodeEnabled, trustedDevice } from "@/lib/devices";
import { issueCode } from "@/lib/email-codes";
import { connectPendingGoogle } from "@/lib/google";
import { handleError, HttpError, readJson } from "@/lib/http";
import { clientIp } from "@/lib/request-info";
import { startSession } from "@/lib/sign-in";
import { requireHuman } from "@/lib/turnstile";

/**
 * Inicio de sesión con correo y contraseña. Cuerpo: { email, password, turnstile_token }.
 * Desde un navegador que Ordina no conoce no abre la sesión todavía: responde 202 con { code_required: true, verification_id… }
 * y manda un código al correo de la cuenta; se termina en POST /api/auth/login/verify.
 * Si venía de "Continuar con Google" con el correo de esta cuenta, al terminar la conecta.
 */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) throw new HttpError(400, "Escribe tu correo y tu contraseña.");
    if (email.length > 254 || password.length > 200) throw new HttpError(401, "Correo o contraseña incorrectos.");
    await requireHuman(request, body.turnstile_token, "login");
    const userId = await authenticate(email, password, clientIp(request));
    if (loginCodeEnabled() && !(await trustedDevice(userId))) {
      const issued = await issueCode(request, { purpose: "login", email: await accountEmail(userId), login: { userId } });
      return Response.json({ code_required: true, ...issued }, { status: 202 });
    }
    await startSession(userId);
    await connectPendingGoogle(userId);
    return Response.json({ ok: true, redirect: "/venta" });
  } catch (error) {
    return handleError(error, "POST /api/auth/login");
  }
}
