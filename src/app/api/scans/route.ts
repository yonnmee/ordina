import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { handleError, HttpError } from "@/lib/http";
import { readScanFile, scanDocument } from "@/lib/ocr";
import { isScanTarget } from "@/lib/scan-types";

/** Lectura de un documento puede tardar: foto o PDF → Claude → datos. */
export const maxDuration = 120;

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
