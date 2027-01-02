import { recordAudit } from "@/lib/audit";
import { cookies } from "next/headers";
import { closeAllSessions } from "@/lib/accounts";
import { requireBusinessSession, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { handleError } from "@/lib/http";

/** «Cerrar todas las sesiones»: la cuenta de quien lo pide sale de todos los equipos, también de este. Cualquier rol. */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    await closeAllSessions(session.userId);
    await recordAudit(session, "security.all_closed", { entity: "session" });
    (await cookies()).set(SESSION_COOKIE, "", sessionCookieOptions(0));
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "POST /api/auth/logout/all");
  }
}
