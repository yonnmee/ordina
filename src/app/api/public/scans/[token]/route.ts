import { getDb } from "@/lib/db";
import { handleError, HttpError } from "@/lib/http";
import { readScanFile, scanDocument } from "@/lib/ocr";
import { claimScanSession, findScanByToken, finishScanSession, isScanToken } from "@/lib/scans";

export const maxDuration = 120;

/**
 * Subida desde el teléfono (sin sesión): el token del enlace es la llave.
 * Lee el documento y deja el resultado en la sesión para que la computadora lo muestre.
 */
export async function POST(request: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await ctx.params;
    if (!isScanToken(token)) throw new HttpError(404, "Este enlace no es válido.");
    const db = await getDb();
    const scan = await findScanByToken(db, token);
    if (!scan) throw new HttpError(404, "Este enlace no es válido.");
    if (scan.status === "done") throw new HttpError(409, "Ya se subió un documento con este enlace. Revísalo en la computadora.");
    if (scan.status === "processing") throw new HttpError(409, "Ya se está leyendo un documento con este enlace.");
    if (scan.status === "expired") throw new HttpError(410, "Este enlace venció. Genera un código QR nuevo en la computadora.");

    const form = await request.formData().catch(() => {
      throw new HttpError(400, "Sube una foto o un PDF.");
    });
    const file = await readScanFile(form.get("file"));
    if (!(await claimScanSession(db, scan.id, file.name))) {
      throw new HttpError(409, "Este enlace ya no admite más subidas. Genera un código QR nuevo en la computadora.");
    }
    try {
      const result = await scanDocument(db, scan.businessId, scan.target, file);
      await finishScanSession(db, scan.id, { result });
      return Response.json({ ok: true });
    } catch (error) {
      const message = error instanceof HttpError ? error.message : "No se pudo leer el documento. Intenta de nuevo.";
      await finishScanSession(db, scan.id, { error: message }).catch(() => {});
      throw error;
    }
  } catch (error) {
    return handleError(error, "POST /api/public/scans/[token]");
  }
}
