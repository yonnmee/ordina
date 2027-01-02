import { recordAudit } from "@/lib/audit";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { requireProfile } from "@/lib/fiscal/profile";
import { voidPurchase } from "@/lib/fiscal/purchases";
import { handleError, HttpError } from "@/lib/http";
import { isUuid } from "@/lib/queries";

/** Quita una compra registrada por error (queda guardada como anulada). */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Compra no encontrada.");
    await withTransaction(async (conn) => {
      await requireProfile(conn, session.businessId);
      await voidPurchase(conn, session.businessId, id);
    });
    await recordAudit(session, "fiscal.purchase_void", { entity: "fiscal_purchase", id });
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "POST /api/fiscal/purchases/[id]/void");
  }
}
