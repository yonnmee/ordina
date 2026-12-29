import type { RowDataPacket } from "mysql2/promise";
import { requireBusiness } from "@/lib/accounts";
import { requireBusinessSession } from "@/lib/auth";
import { getDb, num, type Queryable } from "@/lib/db";
import { depositsByOrder } from "@/lib/deposits";
import { printable } from "@/lib/fiscal/downloads";
import { handleError, HttpError } from "@/lib/http";
import { isUuid } from "@/lib/queries";
import { saleReceiptBlocks, type SaleReceiptData, saleReceiptText, saleReference } from "@/lib/sale-receipt";
import { getSale } from "@/lib/sales";
import { schemaFeatures } from "@/lib/schema";
import { getSettings } from "@/lib/settings";

/** El pedido que se cobró con esta venta. */
async function orderOf(db: Queryable, businessId: string, saleId: string): Promise<(NonNullable<SaleReceiptData["order"]> & { phone: string | null }) | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, channel, customer_name, customer_phone${schemaFeatures().ordersNumber ? ", order_number" : ""} FROM orders WHERE business_id = ? AND sale_id = ? LIMIT 1`,
    [businessId, saleId],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    channel: r.channel,
    order_number: r.order_number === null || r.order_number === undefined ? null : num(r.order_number),
    customer_name: r.customer_name,
    phone: r.customer_phone ?? null,
    deposits: (await depositsByOrder(db, businessId, [r.id])).get(r.id) ?? [],
  };
}

/**
 * Recibo simple de una venta: ticket de 80 mm (por defecto; ?print=1 abre la impresión), PDF (?format=pdf) o
 * ?format=json con el texto para WhatsApp, el teléfono del pedido y el comprobante fiscal vigente, si la venta tiene uno.
 */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Venta no encontrada.");
    const db = await getDb();
    const [business, settings, sale, order] = await Promise.all([requireBusiness(db, businessId), getSettings(db, businessId), getSale(db, businessId, id), orderOf(db, businessId, id)]);
    if (!sale) throw new HttpError(404, "Venta no encontrada.");
    const data: SaleReceiptData = { business, footer: settings.receipt_footer, sale, order };
    if (new URL(request.url).searchParams.get("format") === "json") {
      return Response.json(
        { text: saleReceiptText(data), phone: order?.phone ?? null, total_cents: sale.total_cents, fiscal: sale.receipt?.status === "ISSUED" ? { id: sale.receipt.id, ncf: sale.receipt.ncf } : null },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    return printable(request, `Recibo-${saleReference(id)}`, saleReceiptBlocks(data));
  } catch (error) {
    return handleError(error, "GET /api/sales/[id]/receipt");
  }
}
