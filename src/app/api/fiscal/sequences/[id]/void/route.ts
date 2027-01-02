import { after } from "next/server";
import { recordAudit } from "@/lib/audit";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { syncBusiness } from "@/lib/fiscal/contingency";
import { voidUnusedNumbers } from "@/lib/fiscal/ncfService";
import { requireProfile } from "@/lib/fiscal/profile";
import { isVoidCode } from "@/lib/fiscal/types";
import { handleError, HttpError, logServerError, readJson } from "@/lib/http";
import { isUuid } from "@/lib/queries";

/**
 * Anula los próximos `count` números sin usar. Cuerpo: { count, void_code }.
 * Serie B va al 608 del mes; serie E se avisa a la DGII con un ANECF.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Secuencia no encontrada.");
    const body = await readJson(request);
    const { count, void_code: code } = body;
    if (!Number.isSafeInteger(count) || (count as number) < 1 || (count as number) > 5_000) throw new HttpError(400, "Escribe cuántos números anular (de 1 a 5,000).");
    if (!isVoidCode(code)) throw new HttpError(400, "Elige el motivo de la anulación.");
    const range = await withTransaction(async (conn) => {
      await requireProfile(conn, session.businessId);
      return voidUnusedNumbers(conn, session.businessId, id, count as number, code);
    });
    if (range.from.startsWith("E")) after(() => syncBusiness(session.businessId).catch((error) => logServerError("ANECF", error)));
    await recordAudit(session, "fiscal.sequence_void", { entity: "fiscal_sequence", id, detail: `${range.from} al ${range.to}` });
    return Response.json({ from: range.from, to: range.to });
  } catch (error) {
    return handleError(error, "POST /api/fiscal/sequences/[id]/void");
  }
}
