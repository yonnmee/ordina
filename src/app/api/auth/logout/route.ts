import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";

/** Cierra la sesión: la cookie se borra. */
export async function POST() {
  (await cookies()).set(SESSION_COOKIE, "", sessionCookieOptions(0));
  return Response.json({ ok: true });
}

/**
 * Sesión firmada pero sin negocio en la base (base nueva o negocio desactivado): borra la cookie y manda a /login.
 * Ir directo a /login con esa cookie daría vueltas sin fin, porque proxy.ts devuelve al panel a quien trae sesión.
 */
export async function GET() {
  (await cookies()).set(SESSION_COOKIE, "", sessionCookieOptions(0));
  redirect("/login");
}
