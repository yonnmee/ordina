import { requireBusinessSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { handleError, HttpError } from "@/lib/http";
import { isUuid } from "@/lib/queries";
import { closeScanSession, getScanSession } from "@/lib/scans";

/** Estado de una sesión de subida desde el teléfono (la computadora lo consulta cada pocos segundos). */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Sesión no encontrada.");
    const state = await getScanSession(await getDb(), businessId, id);
    if (!state) throw new HttpError(404, "Sesión no encontrada.");
    return Response.json(state);
  } catch (error) {
    return handleError(error, "GET /api/scans/sessions/[id]");
  }
}

/** Cierra la sesión (se tomó el resultado o se canceló): el enlace deja de servir. */
export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Sesión no encontrada.");
    await closeScanSession(await getDb(), businessId, id);
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "DELETE /api/scans/sessions/[id]");
  }
}
