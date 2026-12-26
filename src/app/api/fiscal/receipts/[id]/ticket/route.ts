import { requireBusinessSession } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { receiptBlocks } from "@/lib/fiscal/documents";
import { printable } from "@/lib/fiscal/downloads";
import { requireProfile } from "@/lib/fiscal/profile";
import { getReceipt, getReceiptLines } from "@/lib/fiscal/receipts";
import { handleError, HttpError } from "@/lib/http";
import { isUuid } from "@/lib/queries";

/** Representación impresa: ticket de 80 mm (por defecto) o PDF (?format=pdf). ?print=1 abre el diálogo de impresión. */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Comprobante no encontrado.");
    const db = await getDb();
    const profile = await requireProfile(db, businessId);
    const receipt = await getReceipt(db, businessId, id);
    return printable(request, receipt.ncf, receiptBlocks(profile, receipt, await getReceiptLines(db, businessId, id)));
  } catch (error) {
    return handleError(error, "GET /api/fiscal/receipts/[id]/ticket");
  }
}
