import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { FORMATS, type Format, isPeriod, SUMMARY_607_COLUMNS, summaryRow607, toTxt } from "@/lib/fiscal/dgiiTxtExporter";
import { download } from "@/lib/fiscal/downloads";
import { buildExport } from "@/lib/fiscal/exportService";
import { requireProfile } from "@/lib/fiscal/profile";
import { handleError, HttpError } from "@/lib/http";

/**
 * /api/fiscal/exports/606?period=AAAAMM → revisión en JSON (filas, errores y avisos).
 * &download=1 → el .TXT para la Oficina Virtual (422 si hay errores). &control=0 quita la primera línea de control.
 * &download=summary (solo 607) → resumen de facturas de consumo menores de RD$250,000.
 */
export async function GET(request: Request, ctx: { params: Promise<{ format: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { format } = await ctx.params;
    if (!FORMATS.includes(format as Format)) throw new HttpError(404, "Formato no encontrado.");
    const params = new URL(request.url).searchParams;
    const period = params.get("period");
    if (!isPeriod(period)) throw new HttpError(400, "Elige el mes.");
    const db = await getDb();
    const profile = await requireProfile(db, session.businessId);
    const result = await buildExport(db, profile, format as Format, period);
    const wanted = params.get("download");
    if (wanted === "summary" && result.consumer_summary) {
      const lines = [SUMMARY_607_COLUMNS.join("|"), summaryRow607(result.consumer_summary).join("|")];
      return download(`${lines.join("\r\n")}\r\n`, `RESUMEN_CONSUMO_607_${profile.rnc}_${period}.TXT`, "text/plain; charset=utf-8");
    }
    if (wanted) {
      if (result.errors.length > 0) {
        return Response.json({ error: `El ${format} tiene ${result.errors.length} error(es) por corregir.`, errors: result.errors }, { status: 422 });
      }
      return download(toTxt(result, profile.rnc, { controlLine: params.get("control") !== "0" }), result.file_name, "text/plain; charset=utf-8");
    }
    return Response.json(result);
  } catch (error) {
    return handleError(error, "GET /api/fiscal/exports/[format]");
  }
}
