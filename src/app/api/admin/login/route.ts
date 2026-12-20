import { cookies } from "next/headers";
import { createSessionToken, passwordMatches, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { handleError, HttpError, readJson } from "@/lib/http";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const password = typeof body.password === "string" ? body.password : "";
    if (!password) throw new HttpError(400, "Escribe la contraseña.");
    if (password.length > 200 || !passwordMatches(password)) {
      throw new HttpError(401, "Contraseña incorrecta.");
    }
    (await cookies()).set(SESSION_COOKIE, createSessionToken(), sessionCookieOptions());
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
