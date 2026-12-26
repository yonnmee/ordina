import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { afterIssue } from "@/lib/fiscal/contingency";
import { requireProfile } from "@/lib/fiscal/profile";
import { issuePurchaseReceipt } from "@/lib/fiscal/purchases";
import { handleError, readJson } from "@/lib/http";

/** Emite un comprobante de Compras (11/41) o de Gastos Menores (13/43) (ver issuePurchaseReceipt). */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const body = await readJson(request);
    const receipt = await withTransaction(async (conn) => issuePurchaseReceipt(conn, await requireProfile(conn, session.businessId), body, session.userId));
    afterIssue(session.businessId, [receipt]);
    return Response.json({ id: receipt.id, ncf: receipt.ncf }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/fiscal/purchases/receipt");
  }
}
