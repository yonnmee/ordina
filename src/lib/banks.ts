import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import type { Queryable } from "./db";
import { HttpError } from "./http";
import { schemaFeatures } from "./schema";
import type { BankAccount } from "./types";

/** Bancos que reciben transferencias. Los datos de cada cuenta se editan en AJUSTES. */
export const BANK_IDS = ["banreservas", "popular"] as const;
const DEFAULT_NAMES: Record<string, string> = { banreservas: "Banreservas", popular: "Popular" };

export async function listBanks(db: Queryable): Promise<BankAccount[]> {
  if (!schemaFeatures().bankAccounts) {
    return BANK_IDS.map((id) => ({
      id,
      bank_name: DEFAULT_NAMES[id],
      account_holder: null,
      account_number: null,
      account_type: null,
      holder_id: null,
      is_active: true,
    }));
  }
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, bank_name, account_holder, account_number, account_type, holder_id, is_active FROM bank_accounts ORDER BY bank_name`,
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
 * Valida el banco de una transferencia. Devuelve null si no hay parte en transferencia
 * o si la base todavía no tiene la columna sales.transfer_bank (migración 003 sin aplicar).
 */
export async function resolveTransferBank(db: Queryable, raw: unknown, transferCents: number): Promise<string | null> {
  if (transferCents <= 0 || !schemaFeatures().salesTransferBank) return null;
  if (typeof raw !== "string" || raw === "") throw new HttpError(400, "Elige el banco de la transferencia.");
  const banks = await listBanks(db);
  const bank = banks.find((b) => b.id === raw);
  if (!bank || !bank.is_active) throw new HttpError(400, "Ese banco no está disponible.");
  return bank.id;
}
