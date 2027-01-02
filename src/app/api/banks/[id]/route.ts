import type { ResultSetHeader } from "mysql2/promise";
import { recordAudit } from "@/lib/audit";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { schemaFeatures } from "@/lib/schema";

const ACCOUNT_TYPES = ["ahorro", "corriente"];

/** Guarda los datos de la cuenta de un banco. Cuerpo: { account_holder, account_number, account_type, holder_id, is_active }. */
export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { businessId } = session;
    const { id } = await ctx.params;
    const db = await getDb();
    if (!schemaFeatures().bankAccounts) {
      throw new HttpError(409, "Falta la tabla de bancos. Corre db/migrations/003_bancos_tomado_por.sql en la base de datos.");
    }
    const body = await readJson(request);
    const holder = text(body.account_holder, "el titular", { max: 120, required: false });
    const number = text(body.account_number, "el número de cuenta", { max: 40, required: false });
    if (number && !/^[0-9\- ]{4,40}$/.test(number)) throw new HttpError(400, "El número de cuenta solo puede tener números y guiones.");
    const holderId = text(body.holder_id, "la cédula o RNC", { max: 30, required: false });
    const type = body.account_type === null || body.account_type === "" || body.account_type === undefined ? null : body.account_type;
    if (type !== null && (typeof type !== "string" || !ACCOUNT_TYPES.includes(type))) throw new HttpError(400, "Tipo de cuenta no válido.");
    if (typeof body.is_active !== "boolean") throw new HttpError(400, "Estado no válido.");
    const [result] = await db.query<ResultSetHeader>(
      `UPDATE bank_accounts SET account_holder = ?, account_number = ?, account_type = ?, holder_id = ?, is_active = ? WHERE id = ? AND business_id = ?`,
      [holder, number, type, holderId, body.is_active, id, businessId],
    );
    if (result.affectedRows === 0) throw new HttpError(404, "Banco no encontrado.");
    await recordAudit(session, "bank.update", { entity: "bank", id, detail: body.is_active === false ? "Desactivado" : "Cambió los datos de la cuenta" });
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "PUT /api/banks/[id]");
  }
}
