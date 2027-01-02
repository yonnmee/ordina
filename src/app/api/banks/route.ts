import type { RowDataPacket } from "mysql2/promise";
import { recordAudit } from "@/lib/audit";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { listBanks } from "@/lib/banks";
import { getDb } from "@/lib/db";
import { scopedId } from "@/lib/catalog";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { schemaFeatures } from "@/lib/schema";

/** Bancos para transferencias (Banreservas y Popular) con los datos de la cuenta. */
export async function GET(request: Request) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const db = await getDb();
    return Response.json({ banks: await listBanks(db, businessId), editable: schemaFeatures().bankAccounts });
  } catch (error) {
    return handleError(error, "GET /api/banks");
  }
}

/** Agrega un banco al negocio. Cuerpo: { bank_name }. Los datos de la cuenta se completan luego con PUT /api/banks/[id]. */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { businessId } = session;
    const name = text((await readJson(request)).bank_name, "el nombre del banco", { max: 80 })!;
    const db = await getDb();
    const [dup] = await db.query<RowDataPacket[]>(`SELECT id FROM bank_accounts WHERE business_id = ? AND LOWER(bank_name) = LOWER(?) LIMIT 1`, [businessId, name]);
    if (dup.length > 0) throw new HttpError(409, "Ya tienes un banco con ese nombre.");
    const id = scopedId(name, businessId, 28);
    await db.query(`INSERT INTO bank_accounts (id, business_id, bank_name) VALUES (?, ?, ?)`, [id, businessId, name]);
    await recordAudit(session, "bank.create", { entity: "bank", id, detail: name });
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/banks");
  }
}
