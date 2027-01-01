import { cookies } from "next/headers";
import { closeAllSessions } from "@/lib/accounts";
import { requireBusinessSession, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { handleError } from "@/lib/http";

/** «Cerrar todas las sesiones»: la cuenta de quien lo pide sale de todos los equipos, también de este. Cualquier rol. */
export async function POST(request: Request) {
  try {
    const { userId } = await requireBusinessSession(request);
    await closeAllSessions(userId);
    (await cookies()).set(SESSION_COOKIE, "", sessionCookieOptions(0));
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "POST /api/auth/logout/all");
  }
}
