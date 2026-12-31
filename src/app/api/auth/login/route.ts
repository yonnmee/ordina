import { authenticate } from "@/lib/accounts";
import { connectPendingGoogle } from "@/lib/google";
import { handleError, HttpError, readJson } from "@/lib/http";
import { clientIp } from "@/lib/request-info";
import { startSession } from "@/lib/sign-in";
import { requireHuman } from "@/lib/turnstile";

/**
 * Inicio de sesión con correo y contraseña. Cuerpo: { email, password, turnstile_token }.
 * Si venía de "Continuar con Google" con el correo de esta cuenta, además la conecta.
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
    await startSession(userId);
    await connectPendingGoogle(userId);
    return Response.json({ ok: true, redirect: "/venta" });
  } catch (error) {
    return handleError(error, "POST /api/auth/login");
  }
}
