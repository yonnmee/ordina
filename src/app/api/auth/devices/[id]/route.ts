import { cookies } from "next/headers";
import { recordAudit } from "@/lib/audit";
import { requireBusinessSession, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { revokeDevice } from "@/lib/devices";
import { handleError, HttpError } from "@/lib/http";

/** Cierra la sesión de UN dispositivo de quien lo pide. Si es el de esta sesión, también sale de aquí. */
export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    const { userId, deviceId } = session;
    const { id } = await ctx.params;
    if (!(await revokeDevice(userId, id))) throw new HttpError(404, "Ese dispositivo ya no está en la lista.");
    const self = id === deviceId;
    await recordAudit(session, "security.device_closed", { entity: "device", id, detail: self ? "El dispositivo desde el que lo pidió" : null });
    if (self) (await cookies()).set(SESSION_COOKIE, "", sessionCookieOptions(0));
    return Response.json({ ok: true, signed_out: self });
  } catch (error) {
    return handleError(error, "DELETE /api/auth/devices/[id]");
  }
}
