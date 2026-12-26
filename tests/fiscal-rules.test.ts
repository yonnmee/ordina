import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { migrationFile, schemaWithFiscal } from "../src/lib/fiscal/ddl.ts";
import { buildIt1, type It1Sale, NO_ADJUSTMENTS } from "../src/lib/fiscal/it1ReportService.ts";
import { buyerError, daysBetween, noteAmountError, refundsItbis } from "../src/lib/fiscal/rules.ts";
import { allocate, computeTax, exemptUnitPrice, type LineInput } from "../src/lib/fiscal/tax.ts";
import { formatTaxId, isValidCedula, isValidRnc, parseTaxId } from "../src/lib/fiscal/tax-id.ts";
import { formatNcf, kindOf, needsExpiry, NO_PAYMENTS } from "../src/lib/fiscal/types.ts";

test("dígito verificador del RNC y la cédula", () => {
  // RNC públicos de entidades conocidas (DGII y bancos).
  for (const rnc of ["401506254", "101010632", "131880738"]) assert.equal(isValidRnc(rnc), true, rnc);
  assert.equal(isValidRnc("401506255"), false);
  assert.equal(isValidRnc("000000000"), false);
  assert.equal(isValidCedula("00100000009"), true);
  assert.equal(isValidCedula("00100000008"), false);
  assert.deepEqual(parseTaxId("4-01-50625-4"), { id: "401506254", type: 1 });
  assert.deepEqual(parseTaxId("001-0000000-9"), { id: "00100000009", type: 2 });
  assert.equal(parseTaxId("401506255"), null);
  assert.deepEqual(parseTaxId("401506255", { trusted: true }), { id: "401506255", type: 1 });
  assert.equal(parseTaxId("RNC401506254"), null);
  assert.equal(formatTaxId("401506254"), "4-01-50625-4");
});

test("numeración y tipos de comprobante", () => {
  assert.equal(formatNcf("B", "01", 7), "B0100000007");
  assert.equal(formatNcf("E", "31", 7), "E310000000007");
  assert.throws(() => formatNcf("B", "01", 100_000_000));
  assert.equal(kindOf("E", "34"), "NOTA_CREDITO");
  assert.equal(kindOf("B", "16"), null);
  assert.equal(needsExpiry("CONSUMO"), false);
  assert.equal(needsExpiry("CREDITO_FISCAL"), true);
});

test("comprador obligatorio: crédito fiscal siempre, consumo desde RD$250,000", () => {
  assert.match(buyerError("CREDITO_FISCAL", 100, null, null)!, /RNC/);
  assert.match(buyerError("CREDITO_FISCAL", 100, "401506254", null)!, /nombre/);
  assert.equal(buyerError("CREDITO_FISCAL", 100, "401506254", "DGII"), null);
  assert.equal(buyerError("CONSUMO", 249_999_99, null, null), null);
  assert.match(buyerError("CONSUMO", 250_000_00, null, null)!, /250,000/);
  assert.equal(buyerError("CONSUMO", 250_000_00, "00100000009", "Ana"), null);
  assert.equal(buyerError("NOTA_CREDITO", 100, null, null), null);
  assert.equal(buyerError("GASTOS_MENORES", 100, null, null), null);
});

test("notas: tope acumulado y 30 días para devolver el ITBIS", () => {
  assert.equal(noteAmountError(10000, 4000, 6000), null);
  assert.match(noteAmountError(10000, 4000, 6001)!, /60\.00/);
  assert.match(noteAmountError(10000, 10000, 1)!, /todo su monto/);
  assert.match(noteAmountError(10000, 0, 0)!, /mayor que cero/);
  assert.equal(daysBetween("2026-02-27", "2026-03-01"), 2);
  assert.equal(refundsItbis("2026-11-26", "2026-12-26"), true);
  assert.equal(refundsItbis("2026-11-25", "2026-12-26"), false);
});

const line = (over: Partial<LineInput>): LineInput => ({ item_name: "x", is_service: false, billing_indicator: 1, quantity: 1, unit_price_cents: 11800, discount_cents: 0, ...over });

test("ITBIS por tasa: las líneas siempre suman el total", () => {
  const { lines, totals } = computeTax([line({ quantity: 3, unit_price_cents: 7550, discount_cents: 125 }), line({ billing_indicator: 2, unit_price_cents: 11600 }), line({ billing_indicator: 4, unit_price_cents: 2500 }), line({ unit_price_cents: 333 })], true);
  assert.equal(totals.total_cents, 3 * 7550 - 125 + 11600 + 2500 + 333);
  assert.equal(totals.itbis16_cents, 1600);
  assert.equal(totals.exempt_cents, 2500);
  assert.equal(lines.reduce((s, l) => s + l.base_cents + l.itbis_cents, 0), totals.total_cents);
  assert.equal(lines.reduce((s, l) => s + l.itbis_cents, 0), totals.itbis18_cents + totals.itbis16_cents);
  const added = computeTax([line({ unit_price_cents: 10000 })], false).totals;
  assert.deepEqual([added.taxed18_cents, added.itbis18_cents, added.total_cents], [10000, 1800, 11800]);
  assert.throws(() => computeTax([line({ discount_cents: 11801 })], true));
});

test("reparto sin perder centavos y precio para clientes exentos", () => {
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(allocate(0, [0, 0]), [0, 0]);
  assert.throws(() => allocate(5, [0]));
  assert.equal(allocate(1_999_999_999, [1_999_999_999, 1_999_999_998]).reduce((a, b) => a + b), 1_999_999_999);
  assert.equal(exemptUnitPrice(11800, 1), 10000);
  assert.equal(exemptUnitPrice(11600, 2), 10000);
  assert.equal(exemptUnitPrice(5000, 4), 5000);
});

const sale = (over: Partial<It1Sale>): It1Sale => ({
  kind: "CONSUMO",
  series: "B",
  taxed18_cents: 10000,
  taxed16_cents: 0,
  taxed0_cents: 0,
  exempt_cents: 0,
  itbis18_cents: 1800,
  itbis16_cents: 0,
  total_cents: 11800,
  itbis_withheld_cents: 0,
  itbis_refundable: true,
  payments: { ...NO_PAYMENTS, cash: 11800 },
  ...over,
});
const purchase = { ncf: "B0100000001", is_credit_note: false, itbis_cents: 500, itbis_withheld_cents: 0, itbis_to_cost_cents: 0, itbis_proportional_cents: 0 };

test("IT-1: ventas netas, formas de pago y liquidación del ITBIS", () => {
  const report = buildIt1(
    "202612",
    [
      sale({}),
      sale({ kind: "CREDITO_FISCAL", series: "E", itbis_withheld_cents: 540, payments: { ...NO_PAYMENTS, card: 11800 } }),
      sale({ kind: "REGIMENES_ESPECIALES", taxed18_cents: 0, itbis18_cents: 0, exempt_cents: 5000, total_cents: 5000, payments: { ...NO_PAYMENTS, credit: 5000 } }),
      sale({ kind: "NOTA_DEBITO", taxed18_cents: 1000, itbis18_cents: 180, total_cents: 1180, payments: { ...NO_PAYMENTS, cash: 1180 } }),
      sale({ kind: "NOTA_CREDITO", taxed18_cents: 2000, itbis18_cents: 360, total_cents: 2360, payments: { ...NO_PAYMENTS, cash: 2360 } }),
      sale({ kind: "NOTA_CREDITO", taxed18_cents: 1000, itbis18_cents: 0, total_cents: 1000, itbis_refundable: false, payments: { ...NO_PAYMENTS, cash: 1000 } }),
    ],
    [purchase, { ...purchase, itbis_cents: 100, is_credit_note: true }],
    { ...NO_ADJUSTMENTS, previous_credit_cents: 200, card_withholding_cents: 100 },
  );
  const s = report.settlement;
  assert.equal(s.total_operations_cents, 10000 + 10000 + 5000 + 1000 - 2000 - 1000);
  assert.equal(s.non_taxed_cents, 5000);
  assert.equal(s.itbis_sales_cents, 1800 + 1800 + 180 - 360);
  assert.equal(s.itbis_deductible_cents, 400);
  assert.equal(s.itbis_payable_cents, 3420 - 400);
  assert.equal(s.difference_payable_cents, 3020 - 200 - 540 - 100);
  assert.equal(s.new_credit_cents, 0);
  assert.equal(s.late_credit_notes_cents, 1000);
  assert.deepEqual([report.payments.gross.cash, report.payments.credit_notes.cash, report.payments.net.cash], [12980, 3360, 9620]);
  assert.equal(report.by_kind.find((k) => k.kind === "NOTA_CREDITO")!.count, 2);
});

test("IT-1: saldo a favor y proporcionalidad", () => {
  const mixed = [sale({}), sale({ taxed18_cents: 0, itbis18_cents: 0, exempt_cents: 10000, total_cents: 10000, payments: { ...NO_PAYMENTS, cash: 10000 } })];
  const s = buildIt1("202612", mixed, [{ ...purchase, itbis_cents: 5000, itbis_to_cost_cents: 1000, itbis_proportional_cents: 2000 }], NO_ADJUSTMENTS).settlement;
  assert.equal(s.proportional_coefficient, 0.5);
  assert.equal(s.itbis_deductible_cents, 5000 - 1000 - 2000 + 1000);
  assert.equal(s.itbis_payable_cents, 0);
  assert.equal(s.itbis_credit_cents, 1200);
  assert.equal(s.new_credit_cents, 1200);
});

test("el SQL generado está al día con ddl.ts (npm run fiscal:sql)", () => {
  const schema = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
  assert.equal(readFileSync(new URL("../db/migrations/012_facturacion_fiscal.sql", import.meta.url), "utf8"), migrationFile());
  assert.equal(schema, schemaWithFiscal(schema));
});
