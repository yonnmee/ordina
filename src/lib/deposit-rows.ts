import type { PeriodTotals } from "./types";

/** Filas de abonos de un cuadre; solo las que tienen dinero, para no alargarlo a quien no usa abonos. */
export function depositRows(t: Pick<PeriodTotals, "deposits_cash_cents" | "deposits_transfer_cents">): [string, number][] {
  const rows: [string, number][] = [
    ["Abonos en efectivo", t.deposits_cash_cents],
    ["Abonos por transferencia", t.deposits_transfer_cents],
  ];
  return rows.filter(([, cents]) => cents !== 0);
}
