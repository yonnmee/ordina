import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import type { Queryable } from "./db";
import { HttpError } from "./http";
import { schemaFeatures } from "./schema";
import type { BankAccount } from "./types";

/** Bancos de UN negocio que reciben transferencias. Los datos de cada cuenta se editan en AJUSTES. */
export async function listBanks(db: Queryable, businessId: string): Promise<BankAccount[]> {
  if (!schemaFeatures().bankAccounts) return [];
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, bank_name, account_holder, account_number, account_type, holder_id, is_active
       FROM bank_accounts WHERE business_id = ? ORDER BY bank_name`,
    [businessId],
  );
  return rows.map((r) => ({
    id: String(r.id),
    bank_name: r.bank_name,
    account_holder: r.account_holder ?? null,
    account_number: r.account_number ?? null,
    account_type: r.account_type ?? null,
    holder_id: r.holder_id ?? null,
    is_active: !!r.is_active,
  }));
}

/**
 * Valida el banco de una transferencia. Devuelve null si no hay parte en transferencia,
 * si la base no tiene la columna sales.transfer_bank o si el negocio todavía no tiene bancos activos.
 */
export async function resolveTransferBank(db: Queryable, businessId: string, raw: unknown, transferCents: number): Promise<string | null> {
  if (transferCents <= 0 || !schemaFeatures().salesTransferBank) return null;
  const active = (await listBanks(db, businessId)).filter((b) => b.is_active);
  if (active.length === 0) return null;
  if (typeof raw !== "string" || raw === "") throw new HttpError(400, "Elige el banco de la transferencia.");
  const bank = active.find((b) => b.id === raw);
  if (!bank) throw new HttpError(400, "Ese banco no está disponible.");
  return bank.id;
}
