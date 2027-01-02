import { recordAudit } from "@/lib/audit";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { countAttempt } from "@/lib/attempts";
import { getDb, withTransaction } from "@/lib/db";
import { requireProfile, saveCertificate } from "@/lib/fiscal/profile";
import { handleError, HttpError } from "@/lib/http";

const MAX_BYTES = 200_000;

/** Sube el certificado digital (.p12 o .pfx): multipart con `file` y `password`. La contraseña no se guarda. */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    const password = form?.get("password");
    if (!(file instanceof File) || file.size === 0) throw new HttpError(400, "Elige el archivo del certificado (.p12 o .pfx).");
    if (file.size > MAX_BYTES) throw new HttpError(400, "El archivo es muy grande para ser un certificado.");
    if (typeof password !== "string" || password.length > 200) throw new HttpError(400, "Escribe la contraseña del certificado.");
    const bytes = Buffer.from(await file.arrayBuffer());
    await countAttempt(await getDb(), "certificate", session.businessId, null);
    await withTransaction(async (conn) => {
      await requireProfile(conn, session.businessId);
      await saveCertificate(conn, session.businessId, bytes, password);
    });
    await recordAudit(session, "fiscal.certificate", { entity: "fiscal" });
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/fiscal/certificate");
  }
}
