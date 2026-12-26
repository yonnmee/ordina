import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { afterIssue } from "@/lib/fiscal/contingency";
import { issueNote } from "@/lib/fiscal/ncfService";
import { requireProfile } from "@/lib/fiscal/profile";
import { isIndicator } from "@/lib/fiscal/tax";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isCents } from "@/lib/money";
import { getOpenShift, isUuid } from "@/lib/queries";

/**
 * Nota de crédito o débito sobre una factura. Cuerpo: { kind, amount_cents (con ITBIS; null = todo lo que queda),
 * reason, concept?: { name, billing_indicator } }
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Comprobante no encontrado.");
    const body = await readJson(request);
    const { kind } = body;
    if (kind !== "NOTA_CREDITO" && kind !== "NOTA_DEBITO") throw new HttpError(400, "Elige nota de crédito o de débito.");
    const amount = body.amount_cents ?? null;
    if (amount !== null && !isCents(amount)) throw new HttpError(400, "El monto de la nota no es válido.");
    const reason = text(body.reason, "el motivo de la nota", { max: 90 })!;
    const raw = body.concept as Record<string, unknown> | null | undefined;
    const concept = raw ? { name: text(raw.name, "el concepto", { max: 150 })!, billing_indicator: raw.billing_indicator } : null;
    if (concept && !isIndicator(concept.billing_indicator)) throw new HttpError(400, "Elige la tasa de ITBIS del concepto.");
    const note = await withTransaction(async (conn) => {
      const shift = await getOpenShift(conn, session.businessId, { forUpdate: true });
      return issueNote(conn, await requireProfile(conn, session.businessId), id, {
        kind,
        amount_cents: amount,
        reason,
        concept: concept as Parameters<typeof issueNote>[3]["concept"],
        shift_id: shift?.id ?? null,
        created_by: session.userId,
      });
    });
    afterIssue(session.businessId, [note]);
    return Response.json({ id: note.id, ncf: note.ncf, itbis_refundable: note.itbis_refundable }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/fiscal/receipts/[id]/notes");
  }
}
