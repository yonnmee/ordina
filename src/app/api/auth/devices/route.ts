import { requireBusinessSession } from "@/lib/auth";
import { listDevices } from "@/lib/devices";
import { handleError } from "@/lib/http";

/** Los dispositivos de quien pregunta (cualquier rol). `current` es el de esta sesión; null si se abrió antes de existir la lista. */
export async function GET(request: Request) {
  try {
    const { userId, deviceId } = await requireBusinessSession(request);
    return Response.json({ devices: await listDevices(userId), current: deviceId }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleError(error, "GET /api/auth/devices");
  }
}
