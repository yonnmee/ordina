import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { handleError, HttpError } from "@/lib/http";
import { isOcrConfigured, readScanFile, scanDocument } from "@/lib/ocr";
import { isScanTarget } from "@/lib/scan-types";

/** Si la lectura de documentos está configurada en el servidor (la interfaz oculta los botones si no). */
export async function GET(request: Request) {
  try {
    await requireBusinessSession(request);
    return Response.json({ enabled: isOcrConfigured() });
  } catch (error) {
    return handleError(error, "GET /api/scans");
  }
}

/** Lectura de un documento puede tardar: foto o PDF → Google Vision o Claude → datos. */
export const maxDuration = 95;

/**
 * Lee una foto o un PDF subido desde la computadora y devuelve los datos para revisar.
 * Cuerpo (multipart/form-data): file, target ('catalog' | 'expense' | 'inventory'). No guarda nada.
 */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    const form = await request.formData().catch(() => {
      throw new HttpError(400, "Sube una foto o un PDF.");
    });
    const target = form.get("target");
    if (!isScanTarget(target)) throw new HttpError(400, "Sección no válida.");
    if (target === "catalog") requireRole(session, MANAGER_ROLES);
    const file = await readScanFile(form.get("file"));
    const result = await scanDocument(await getDb(), session.businessId, target, file);
    return Response.json({ result });
  } catch (error) {
    return handleError(error, "POST /api/scans");
  }
}
