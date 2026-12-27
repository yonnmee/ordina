import { authenticate } from "@/lib/accounts";
import { handleError, HttpError, readJson } from "@/lib/http";
import { startSession } from "@/lib/sign-in";

/** Inicio de sesión con correo y contraseña. Cuerpo: { email, password }. */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) throw new HttpError(400, "Escribe tu correo y tu contraseña.");
    if (email.length > 254 || password.length > 200) throw new HttpError(401, "Correo o contraseña incorrectos.");
    await startSession(await authenticate(email, password));
    return Response.json({ ok: true, redirect: "/venta" });
  } catch (error) {
    return handleError(error, "POST /api/auth/login");
  }
}
