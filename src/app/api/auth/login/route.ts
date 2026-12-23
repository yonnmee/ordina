import { cookies } from "next/headers";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { authenticate } from "@/lib/accounts";
import { handleError, HttpError, readJson } from "@/lib/http";

/** Inicio de sesión con correo y contraseña. Cuerpo: { email, password }. */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) throw new HttpError(400, "Escribe tu correo y tu contraseña.");
    if (email.length > 254 || password.length > 200) throw new HttpError(401, "Correo o contraseña incorrectos.");
    const { userId, businessId, role } = await authenticate(email, password);
    (await cookies()).set(SESSION_COOKIE, await createSessionToken(userId, businessId, role), sessionCookieOptions());
    return Response.json({ ok: true, redirect: "/venta" });
  } catch (error) {
    return handleError(error, "POST /api/auth/login");
  }
}
