import QRCode from "qrcode";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { handleError, HttpError, readJson } from "@/lib/http";
import { isScanTarget } from "@/lib/scan-types";
import { createScanSession, publicBaseUrl } from "@/lib/scans";

/**
 * Crea una sesión para subir el documento desde el teléfono. Cuerpo: { target }.
 * Devuelve el enlace de un solo uso y su código QR (SVG). La computadora consulta luego /api/scans/sessions/:id.
 */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    const body = await readJson(request);
    if (!isScanTarget(body.target)) throw new HttpError(400, "Sección no válida.");
    if (body.target === "catalog") requireRole(session, MANAGER_ROLES);
    const created = await createScanSession(await getDb(), session.businessId, session.userId, body.target);
    const base = publicBaseUrl(request);
    const url = `${base.url}/subir/${created.token}`;
    const qr_svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0b1f3a", light: "#ffffff" } });
    return Response.json({ id: created.id, url, qr_svg, expires_at: created.expires_at, lan: base.lanFallback }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/scans/sessions");
  }
}
