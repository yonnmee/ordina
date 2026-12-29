import assert from "node:assert/strict";
import { test } from "node:test";
import { splitOrderPayment } from "../src/lib/order-split.ts";

test("sin abono, todo se cobra ahora", () => {
  assert.deepEqual(splitOrderPayment(150000, [], "efectivo"), { rest_cents: 150000, cash_cents: 150000, transfer_cents: 0, card_cents: 0, prepaid_cash_cents: 0, prepaid_transfer_cents: 0 });
});

test("abono en efectivo y resto con tarjeta", () => {
  const s = splitOrderPayment(150000, [{ method: "efectivo", amount_cents: 50000 }], "tarjeta")!;
  assert.deepEqual(s, { rest_cents: 100000, cash_cents: 50000, transfer_cents: 100000, card_cents: 100000, prepaid_cash_cents: 50000, prepaid_transfer_cents: 0 });
});

test("la venta siempre suma el total, con cualquier mezcla", () => {
  const deposits = [{ method: "tarjeta" as const, amount_cents: 1001 }, { method: null, amount_cents: 299 }, { method: "transferencia" as const, amount_cents: 700 }];
  for (const method of ["efectivo", "tarjeta", "transferencia"] as const) {
    const s = splitOrderPayment(10000, deposits, method)!;
    assert.equal(s.cash_cents + s.transfer_cents, 10000);
    assert.equal(s.prepaid_cash_cents, 299); // sin método (de antes): efectivo
    assert.equal(s.prepaid_transfer_cents, 1701);
    assert.equal(s.rest_cents, 8000);
  }
});

test("pagado completo con abonos, y abonos de más", () => {
  assert.equal(splitOrderPayment(500, [{ method: "efectivo", amount_cents: 500 }], "tarjeta")!.card_cents, 0);
  assert.equal(splitOrderPayment(500, [{ method: "efectivo", amount_cents: 501 }], "efectivo"), null);
});
