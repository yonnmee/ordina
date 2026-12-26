import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { deleteCustomer, findCustomer, listCustomers, saveCustomer } from "@/lib/fiscal/customers";
import { requireProfile } from "@/lib/fiscal/profile";
import { parseTaxId } from "@/lib/fiscal/tax-id";
import { handleError, HttpError, readJson } from "@/lib/http";
import { isUuid } from "@/lib/queries";

/** ?tax_id= busca uno (para completar el nombre en VENTA); ?q= lista por nombre o número. */
export async function GET(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    const db = await getDb();
    await requireProfile(db, session.businessId);
    const params = new URL(request.url).searchParams;
    const taxId = params.get("tax_id");
    if (taxId !== null) {
      const parsed = parseTaxId(taxId, { trusted: true });
      const customer = parsed ? await findCustomer(db, session.businessId, parsed.id) : null;
      return Response.json({ customer, is_valid: !!parsed && (!!parseTaxId(taxId) || !!customer?.verified_manually) });
    }
    return Response.json({ customers: await listCustomers(db, session.businessId, (params.get("q") ?? "").trim().slice(0, 100)) });
  } catch (error) {
    return handleError(error, "GET /api/fiscal/customers");
  }
}

/** Crea o actualiza un cliente por su RNC o cédula. */
export async function PUT(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const db = await getDb();
    await requireProfile(db, session.businessId);
    await saveCustomer(db, session.businessId, await readJson(request));
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "PUT /api/fiscal/customers");
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const id = new URL(request.url).searchParams.get("id");
    if (!isUuid(id)) throw new HttpError(404, "Cliente no encontrado.");
    const db = await getDb();
    await requireProfile(db, session.businessId);
    await deleteCustomer(db, session.businessId, id);
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "DELETE /api/fiscal/customers");
  }
}
