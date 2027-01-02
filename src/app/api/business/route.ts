import { recordAudit } from "@/lib/audit";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { requireBusiness, updateBusiness } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { getSettings } from "@/lib/settings";

const CURRENCY_PATTERN = /^[^\s<>"'&\\]{1,8}$/;

/** Datos del negocio de la sesión (nombre, moneda, teléfono, canales activos, pie de recibo) y el rol de quien consulta. */
export async function GET(request: Request) {
  try {
    const { businessId, role } = await requireBusinessSession(request);
    const db = await getDb();
    const [business, settings] = await Promise.all([requireBusiness(db, businessId), getSettings(db, businessId)]);
    return Response.json(
      { business, role, active_channels: settings.active_channels, receipt_footer: settings.receipt_footer },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleError(error, "GET /api/business");
  }
}

/** Cuerpo: { name, phone?, address?, currency_symbol }. Solo OWNER y ADMIN. */
export async function PUT(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const body = await readJson(request);
    const name = text(body.name, "el nombre del negocio", { max: 120 })!;
    const phone = text(body.phone, "el teléfono", { max: 30, required: false });
    if (phone && !/^[0-9+\-\s().]{7,30}$/.test(phone)) throw new HttpError(400, "El teléfono no es válido.");
    const address = text(body.address, "la dirección", { max: 255, required: false });
    const currency = text(body.currency_symbol, "la moneda", { max: 8 })!;
    if (!CURRENCY_PATTERN.test(currency)) throw new HttpError(400, "La moneda no es válida (por ejemplo RD$, US$ o €).");
    const db = await getDb();
    await updateBusiness(db, session.businessId, { name, phone, address, currency_symbol: currency });
    await recordAudit(session, "business.update", { entity: "business", id: session.businessId, detail: name });
    return Response.json({ business: await requireBusiness(db, session.businessId) });
  } catch (error) {
    return handleError(error, "PUT /api/business");
  }
}
