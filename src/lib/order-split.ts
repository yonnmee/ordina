import type { PaymentMethod } from "./labels";

/** Montos de la venta de un pedido: lo que ya entró como abono más el resto que se cobra ahora. */
export type OrderSplit = {
  /** Lo que se cobra ahora. */
  rest_cents: number;
  cash_cents: number;
  /** Todo lo que no es efectivo, con la tarjeta incluida. */
  transfer_cents: number;
  card_cents: number;
  prepaid_cash_cents: number;
  prepaid_transfer_cents: number;
};

/** null si los abonos pasan del total. Un abono sin método (anotado antes de la migración 016) se toma como efectivo. */
export function splitOrderPayment(
  totalCents: number,
  deposits: { method: PaymentMethod | null; amount_cents: number }[],
  method: PaymentMethod,
): OrderSplit | null {
  const paidWith = (match: (m: PaymentMethod) => boolean) => deposits.reduce((s, d) => (match(d.method ?? "efectivo") ? s + d.amount_cents : s), 0);
  const prepaidCash = paidWith((m) => m === "efectivo");
  const prepaidTransfer = paidWith((m) => m !== "efectivo");
  const rest = totalCents - prepaidCash - prepaidTransfer;
  if (rest < 0) return null;
  return {
    rest_cents: rest,
    cash_cents: prepaidCash + (method === "efectivo" ? rest : 0),
    transfer_cents: prepaidTransfer + (method === "efectivo" ? 0 : rest),
    card_cents: paidWith((m) => m === "tarjeta") + (method === "tarjeta" ? rest : 0),
    prepaid_cash_cents: prepaidCash,
    prepaid_transfer_cents: prepaidTransfer,
  };
}
