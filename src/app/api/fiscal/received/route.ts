import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { requireProfile } from "@/lib/fiscal/profile";
import { listReceived, receiveXml } from "@/lib/fiscal/receivedService";
import { handleError, HttpError } from "@/lib/http";

const MAX_BYTES = 2_000_000;

export async function GET(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const db = await getDb();
    await requireProfile(db, session.businessId);
    return Response.json({ received: await listReceived(db, session.businessId) });
  } catch (error) {
    return handleError(error, "GET /api/fiscal/received");
  }
}

/** Carga el XML de un e-CF que envió un proveedor: multipart con `file`. */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const file = (await request.formData().catch(() => null))?.get("file");
    if (!(file instanceof File) || file.size === 0) throw new HttpError(400, "Elige el archivo XML.");
    if (file.size > MAX_BYTES) throw new HttpError(400, "El archivo es muy grande (máximo 2 MB).");
    const profile = await requireProfile(await getDb(), session.businessId);
    return Response.json(await receiveXml(profile, await file.text()), { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/fiscal/received");
  }
}
