import assert from "node:assert/strict";
import { test } from "node:test";
import { receiptPayments, saleReceiptBlocks, type SaleReceiptData, saleReceiptText, whatsappLink, whatsappNumber } from "../src/lib/sale-receipt.ts";

const data: SaleReceiptData = {
  business: { name: "Mi Negocio", phone: "809-555-0100", address: null, currency_symbol: "RD$" },
  footer: "Gracias por su compra",
  sale: {
    id: "3f9c2b00-0000-4000-8000-000000000000", status: "paid", created_at: "2026-12-30T15:00:00Z", customer_name: null,
    cash_cents: 50000, transfer_cents: 100000, card_cents: 100000, prepaid_cash_cents: 50000, prepaid_transfer_cents: 0,
    total_cents: 150000, discount_cents: 0, discount_percent: 0,
    items: [{ item_name: "Bandeja", quantity: 3, unit_price_cents: 50000, line_total_cents: 150000 }],
  },
  order: { id: "x", channel: "counter", order_number: 124, customer_name: "Ana", deposits: [{ method: "efectivo", amount_cents: 50000, created_at: "2026-12-28T15:00:00Z" }] },
};

test("pagos del recibo: abono con su fecha y resto", () => {
  assert.deepEqual(receiptPayments(data), [{ label: "Abono 28/12/2026 · Efectivo", cents: 50000 }, { label: "Tarjeta", cents: 100000 }]);
  // El pedido ya no tiene esos abonos: vale lo que guardó la venta.
  assert.deepEqual(receiptPayments({ sale: data.sale, order: { ...data.order!, deposits: [] } })[0], { label: "Abono anterior", cents: 50000 });
});

test("venta normal sin pedido", () => {
  const sale = { ...data.sale, cash_cents: 150000, transfer_cents: 0, card_cents: 0, prepaid_cash_cents: 0 };
  assert.deepEqual(receiptPayments({ sale, order: null }), [{ label: "Efectivo", cents: 150000 }]);
  assert.match(saleReceiptText({ ...data, sale, order: null }), /Recibo No\. 3F9C2B/);
});

test("texto e impreso dicen lo mismo y avisan que no es fiscal", () => {
  const message = saleReceiptText(data);
  assert.match(message, /Recibo No\. 000124/);
  assert.match(message, /Cliente: Ana/);
  assert.match(message, /\*Total: RD\$ 1,500\.00\*/);
  assert.match(message, /no es un comprobante fiscal/);
  assert.ok(saleReceiptBlocks(data).some((b) => b.type === "row" && b.left === "TOTAL" && b.right === "RD$ 1,500.00"));
  assert.match(saleReceiptText({ ...data, sale: { ...data.sale, status: "voided" } }), /ANULADA/);
});

test("teléfono para WhatsApp", () => {
  assert.equal(whatsappNumber("809-555-0100"), "18095550100");
  assert.equal(whatsappNumber("+1 (849) 555-0100"), "18495550100");
  assert.equal(whatsappNumber("0034 612 345 678"), "34612345678");
  assert.equal(whatsappNumber("555-0100"), null);
  assert.equal(whatsappLink(null, "a b"), "https://wa.me/?text=a%20b");
});
