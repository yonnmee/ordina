import type { RowDataPacket } from "mysql2/promise";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb, withTransaction } from "@/lib/db";
import { afterIssue } from "@/lib/fiscal/contingency";
import { isPeriod, periodRange } from "@/lib/fiscal/dgiiTxtExporter";
import { issueReceipt } from "@/lib/fiscal/ncfService";
import { requireProfile } from "@/lib/fiscal/profile";
import { isoDate } from "@/lib/fiscal/purchases";
import { toReceipt } from "@/lib/fiscal/receipts";
import { resolveSaleFiscal } from "@/lib/fiscal/saleReceipts";
import { computeTax, exemptUnitPrice, isIndicator } from "@/lib/fiscal/tax";
import { NO_PAYMENTS, type PaymentKey } from "@/lib/fiscal/types";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isCents } from "@/lib/money";
import { getOpenShift } from "@/lib/queries";

const PAGE = 200;

/** Comprobantes de un mes: ?period=AAAAMM&kind=&status=&q= (NCF, RNC o nombre). */
export async function GET(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const db = await getDb();
    await requireProfile(db, session.businessId);
    const params = new URL(request.url).searchParams;
    const period = params.get("period");
    if (!isPeriod(period)) throw new HttpError(400, "Elige el mes.");
    const { from, to } = periodRange(period);
    const where = ["business_id = ?", "issued_on BETWEEN ? AND ?"];
    const values: unknown[] = [session.businessId, from, to];
    const kind = params.get("kind");
    if (kind) {
      where.push("kind = ?");
      values.push(kind);
    }
    const status = params.get("status");
    if (status === "VOIDED") where.push("status = 'VOIDED'");
    else if (status === "ATTENTION") where.push("status = 'ISSUED' AND dgii_status IN ('PENDING', 'SENDING', 'SENT', 'REJECTED', 'CONDITIONAL')");
    else if (status === "CONTINGENCY") where.push("is_contingency");
    const search = (params.get("q") ?? "").trim().slice(0, 60);
    if (search) {
      const like = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
      where.push("(ncf LIKE ? OR party_name LIKE ? OR party_tax_id LIKE ?)");
      values.push(like, like, like);
    }
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT * FROM fiscal_receipts WHERE ${where.join(" AND ")} ORDER BY issued_at DESC, ncf DESC LIMIT ${PAGE + 1}`,
      values,
    );
    return Response.json({ receipts: rows.slice(0, PAGE).map(toReceipt), has_more: rows.length > PAGE });
  } catch (error) {
    return handleError(error, "GET /api/fiscal/receipts");
  }
}

/** Formas de pago de una factura hecha a mano. El efectivo entra por VENTA, que es la que cuadra la caja. */
const METHODS: readonly PaymentKey[] = ["credit", "transfer", "card", "gift", "barter", "other_forms"];

/**
 * Factura fuera de la caja, por ejemplo a crédito. Precios con ITBIS incluido.
 * Cuerpo: { kind, tax_id, name, payment_method, due_on?, lines: [{ item_name, is_service, billing_indicator, quantity, unit_price_cents }] }
 */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const body = await readJson(request);
    const method = body.payment_method as PaymentKey;
    if (!METHODS.includes(method)) throw new HttpError(400, "Elige la forma de pago. Las ventas en efectivo se cobran en Venta.");
    const dueOn = isoDate(body.due_on, "La fecha límite de pago", { required: false });
    if (method === "credit" && !dueOn) throw new HttpError(400, "Una venta a crédito necesita la fecha límite de pago.");
    if (!Array.isArray(body.lines) || body.lines.length === 0 || body.lines.length > 100) throw new HttpError(400, "Agrega al menos una línea (máximo 100).");
    const rawLines = body.lines as Record<string, unknown>[];
    const receipt = await withTransaction(async (conn) => {
      const shift = await getOpenShift(conn, session.businessId, { forUpdate: true });
      const fiscal = await resolveSaleFiscal(conn, session.businessId, { kind: body.kind, tax_id: body.tax_id, name: body.name });
      const lines = rawLines.map((l) => {
        const quantity = l.quantity;
        if (!Number.isSafeInteger(quantity) || (quantity as number) < 1 || (quantity as number) > 100_000) throw new HttpError(400, "Cantidad no válida.");
        if (!isCents(l.unit_price_cents) || l.unit_price_cents === 0) throw new HttpError(400, "Escribe el precio de cada línea.");
        if (!isIndicator(l.billing_indicator)) throw new HttpError(400, "Elige la tasa de ITBIS de cada línea.");
        return {
          item_name: text(l.item_name, "la descripción", { max: 150 })!,
          is_service: l.is_service === true,
          billing_indicator: fiscal!.exempt ? (4 as const) : l.billing_indicator,
          quantity: quantity as number,
          unit_price_cents: fiscal!.exempt ? exemptUnitPrice(l.unit_price_cents, l.billing_indicator) : l.unit_price_cents,
          discount_cents: 0,
        };
      });
      const tax = computeTax(lines, true);
      return issueReceipt(conn, fiscal!.profile, {
        kind: fiscal!.kind,
        party: fiscal!.party,
        ...tax,
        prices_include_itbis: true,
        payments: { ...NO_PAYMENTS, [method]: tax.totals.total_cents },
        payment_term: method === "credit" ? 2 : 1,
        due_on: method === "credit" ? dueOn : null,
        shift_id: shift?.id ?? null,
        created_by: session.userId,
      });
    });
    afterIssue(session.businessId, [receipt]);
    return Response.json({ id: receipt.id, ncf: receipt.ncf }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/fiscal/receipts");
  }
}
