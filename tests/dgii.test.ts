import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dgiiAmount,
  dgiiDate,
  dgiiPeriod,
  FORMAT_606_COLUMNS,
  FORMAT_607_COLUMNS,
  formatEncf,
  goesIn607,
  goesInConsumerSummary,
  idTypeOf,
  parseNcf,
  row606,
  row607,
  saleEcfType,
  splitItbis,
  type PurchaseRecord,
  type SaleRecord,
} from "../src/lib/dgii.ts";

test("montos y fechas en el formato de la DGII", () => {
  assert.equal(dgiiAmount(125075), "1250.75");
  assert.equal(dgiiAmount(5), "0.05");
  assert.equal(dgiiAmount(-1000), "-10.00");
  assert.equal(dgiiDate("2026-12-26"), "20261226");
  assert.equal(dgiiDate("2026-12-26T15:00:00Z"), "20261226");
  assert.equal(dgiiDate(null), "");
  assert.equal(dgiiPeriod("2026-12-26"), "202612");
});

test("RNC, cédula y NCF", () => {
  assert.equal(idTypeOf("1-31-23456-7"), 1);
  assert.equal(idTypeOf("001-1234567-8"), 2);
  assert.equal(idTypeOf("12345"), null);
  assert.deepEqual(parseNcf("B0100000001"), { series: "B", type: "01", sequence: 1 });
  assert.deepEqual(parseNcf("e320000000015"), { series: "E", type: "32", sequence: 15 });
  assert.equal(parseNcf("E420000000001"), null);
  assert.equal(parseNcf("B0500000001"), null);
  assert.equal(parseNcf("B010000001"), null);
  assert.equal(formatEncf("32", 15), "E320000000015");
  assert.throws(() => formatEncf("31", 0));
});

test("ITBIS incluido en el precio", () => {
  assert.deepEqual(splitItbis(11800, 18), { base_cents: 10000, itbis_cents: 1800 });
  assert.deepEqual(splitItbis(7500, 18), { base_cents: 6356, itbis_cents: 1144 });
  assert.deepEqual(splitItbis(7500, null), { base_cents: 7500, itbis_cents: 0 });
  assert.deepEqual(splitItbis(7500, 0), { base_cents: 7500, itbis_cents: 0 });
});

test("tipo de e-CF y resumen de consumo", () => {
  assert.equal(saleEcfType("131234567"), "31");
  assert.equal(saleEcfType(null), "32");
  assert.equal(saleEcfType("abc"), "32");
  assert.equal(goesInConsumerSummary("32", 249_999_99), true);
  assert.equal(goesInConsumerSummary("32", 250_000_00), false);
  assert.equal(goesInConsumerSummary("31", 100), false);
});

const purchase: PurchaseRecord = {
  supplier_id: "1-31-23456-7",
  purchase_type: 9,
  ncf: "B0100000123",
  modified_ncf: null,
  invoice_date: "2026-12-03",
  payment_date: "2026-12-05",
  services_cents: 0,
  goods_cents: 100000,
  itbis_cents: 18000,
  itbis_withheld_cents: 0,
  itbis_proportional_cents: 0,
  itbis_to_cost_cents: 0,
  isr_retention_type: null,
  isr_withheld_cents: 0,
  selective_tax_cents: 0,
  other_taxes_cents: 0,
  tip_cents: 0,
  payment_form: 2,
};

test("fila del 606", () => {
  const row = row606(purchase);
  assert.equal(row.length, FORMAT_606_COLUMNS.length);
  assert.deepEqual(row.slice(0, 11), ["131234567", "1", "09", "B0100000123", "", "20261203", "20261205", "0.00", "1000.00", "1000.00", "180.00"]);
  assert.equal(row[14], "180.00");
  assert.equal(row[22], "02");
  assert.throws(() => row606({ ...purchase, supplier_id: "123" }));
  assert.throws(() => row606({ ...purchase, itbis_withheld_cents: 100, payment_date: null }));
  assert.throws(() => row606({ ...purchase, isr_withheld_cents: 100 }));
});

const sale: SaleRecord = {
  buyer_id: "131234567",
  buyer_id_type: 1,
  ncf: "B0100000045",
  modified_ncf: null,
  income_type: "01",
  invoice_date: "2026-12-10",
  withholding_date: null,
  amount_cents: 10000,
  itbis_cents: 1800,
  itbis_withheld_cents: 0,
  isr_withheld_cents: 0,
  selective_tax_cents: 0,
  other_taxes_cents: 0,
  tip_cents: 0,
  cash_cents: 5000,
  transfer_cents: 6800,
  card_cents: 0,
  credit_cents: 0,
  gift_cents: 0,
  barter_cents: 0,
  other_forms_cents: 0,
};

test("fila del 607", () => {
  const row = row607(sale);
  assert.equal(row.length, FORMAT_607_COLUMNS.length);
  assert.deepEqual(row.slice(0, 9), ["131234567", "1", "B0100000045", "", "01", "20261210", "", "100.00", "18.00"]);
  assert.deepEqual(row.slice(16, 18), ["50.00", "68.00"]);
  assert.throws(() => row607({ ...sale, cash_cents: 0 }));
  assert.throws(() => row607({ ...sale, isr_withheld_cents: 100, cash_cents: 5100 }));
});

test("qué ventas van una por una en el 607", () => {
  assert.equal(goesIn607(sale), true);
  assert.equal(goesIn607({ ...sale, ncf: "B0200000001" }), false);
  assert.equal(goesIn607({ ...sale, ncf: "B0200000001", amount_cents: 250_000_00 }), true);
  assert.equal(goesIn607({ ...sale, ncf: "E310000000001" }), false);
});
