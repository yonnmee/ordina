import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { afterIssue } from "@/lib/fiscal/contingency";
import { readParty } from "@/lib/fiscal/customers";
import { reissueRejected } from "@/lib/fiscal/ncfService";
import { requireProfile } from "@/lib/fiscal/profile";
import { handleError, HttpError, readJson } from "@/lib/http";
import { isUuid } from "@/lib/queries";

/** Emite de nuevo un e-CF rechazado, con otro número. Cuerpo opcional: { tax_id, name } para corregir al cliente. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Comprobante no encontrado.");
    const body = await readJson(request);
    const receipt = await withTransaction(async (conn) => {
      const profile = await requireProfile(conn, session.businessId);
      const party = body.tax_id ? await readParty(conn, session.businessId, body.tax_id, body.name) : undefined;
      return reissueRejected(conn, profile, id, session.userId, party);
    });
    afterIssue(session.businessId, [receipt]);
    return Response.json({ id: receipt.id, ncf: receipt.ncf }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/fiscal/receipts/[id]/reissue");
  }
}
