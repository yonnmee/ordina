import type { RowDataPacket } from "mysql2/promise";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { download } from "@/lib/fiscal/downloads";
import { requireProfile } from "@/lib/fiscal/profile";
import { handleError, HttpError } from "@/lib/http";
import { isUuid } from "@/lib/queries";

/** El XML firmado que se conserva 10 años. ?kind=RFCE para el resumen de consumo. */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Comprobante no encontrado.");
    const db = await getDb();
    await requireProfile(db, session.businessId);
    const kind = new URL(request.url).searchParams.get("kind") === "RFCE" ? "RFCE" : "ECF";
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT xml, file_name FROM ecf_files WHERE business_id = ? AND receipt_id = ? AND kind = ? ORDER BY created_at DESC LIMIT 1`,
      [session.businessId, id, kind],
    );
    if (!rows[0]) throw new HttpError(404, "Este comprobante no tiene XML.");
    return download(rows[0].xml, rows[0].file_name, "application/xml; charset=utf-8");
  } catch (error) {
    return handleError(error, "GET /api/fiscal/receipts/[id]/xml");
  }
}
