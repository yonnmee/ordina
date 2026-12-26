import "server-only";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { Queryable } from "../db";
import { HttpError, text } from "../http";
import { type Party, resolveTaxId } from "./ncfService";
import { parseTaxId } from "./tax-id";
import { CUSTOMER_TYPES, type CustomerType } from "./types";

export type FiscalCustomer = {
  id: string;
  tax_id: string;
  name: string;
  customer_type: CustomerType;
  itbis_exempt: boolean;
  verified_manually: boolean;
};

const toCustomer = (r: RowDataPacket): FiscalCustomer => ({
  id: r.id,
  tax_id: r.tax_id,
  name: r.name,
  customer_type: r.customer_type,
  itbis_exempt: !!r.itbis_exempt,
  verified_manually: !!r.verified_manually,
});

export async function listCustomers(db: Queryable, businessId: string, search: string): Promise<FiscalCustomer[]> {
  const digits = search.replace(/\D/g, "");
  const like = (s: string) => `%${s.replace(/[\\%_]/g, "\\$&")}%`;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT * FROM fiscal_customers WHERE business_id = ?${search ? " AND (name LIKE ? OR (? <> '' AND tax_id LIKE ?))" : ""} ORDER BY name LIMIT 100`,
    search ? [businessId, like(search), digits, like(digits)] : [businessId],
  );
  return rows.map(toCustomer);
}

export async function findCustomer(db: Queryable, businessId: string, taxId: string): Promise<FiscalCustomer | null> {
  const [rows] = await db.query<RowDataPacket[]>(`SELECT * FROM fiscal_customers WHERE business_id = ? AND tax_id = ?`, [businessId, taxId]);
  return rows[0] ? toCustomer(rows[0]) : null;
}

/** Crea o actualiza un cliente (solo administradores): aquí se decide quién está exento de ITBIS. */
export async function saveCustomer(db: Queryable, businessId: string, body: Record<string, unknown>): Promise<void> {
  const raw = text(body.tax_id, "el RNC o la cédula", { max: 20 })!;
  const verified = body.verified_manually === true;
  const taxId = parseTaxId(raw, { trusted: verified });
  if (!taxId) {
    throw new HttpError(400, "El RNC o la cédula no cumple el dígito verificador. Si ya lo confirmaste en la página de la DGII, marca «Verificado en la DGII».");
  }
  const type = body.customer_type;
  if (typeof type !== "string" || !Object.hasOwn(CUSTOMER_TYPES, type)) throw new HttpError(400, "Elige el tipo de cliente.");
  const exempt = type === "REGIMEN_ESPECIAL" || (type === "GUBERNAMENTAL" && body.itbis_exempt === true);
  await db.query(
    `INSERT INTO fiscal_customers (id, business_id, tax_id, name, customer_type, itbis_exempt, verified_manually) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), customer_type = VALUES(customer_type), itbis_exempt = VALUES(itbis_exempt), verified_manually = VALUES(verified_manually)`,
    [crypto.randomUUID(), businessId, taxId.id, text(body.name, "el nombre", { max: 150 }), type, exempt, verified],
  );
}

export async function deleteCustomer(db: Queryable, businessId: string, id: string): Promise<void> {
  const [result] = await db.query<ResultSetHeader>(`DELETE FROM fiscal_customers WHERE id = ? AND business_id = ?`, [id, businessId]);
  if (result.affectedRows === 0) throw new HttpError(404, "Cliente no encontrado.");
}

/** Cliente o proveedor escrito a mano: RNC o cédula y nombre (si falta el nombre, el que ya estaba guardado). */
export async function readParty(db: Queryable, businessId: string, rawId: unknown, rawName: unknown): Promise<Party> {
  const name = text(rawName, "el nombre o la razón social", { max: 150, required: false });
  const raw = text(rawId, "el RNC o la cédula", { max: 20, required: false });
  if (!raw) return { tax_id: null, name, type: null };
  const taxId = await resolveTaxId(db, businessId, raw);
  return { tax_id: taxId.id, name: name ?? (await findCustomer(db, businessId, taxId.id))?.name ?? null, type: taxId.type };
}
