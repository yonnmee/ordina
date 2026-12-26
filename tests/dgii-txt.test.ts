import assert from "node:assert/strict";
import { test } from "node:test";
import {
  export606,
  export607,
  export608,
  FORMAT_606_COLUMNS,
  FORMAT_607_COLUMNS,
  isPeriod,
  periodRange,
  type PurchaseRecord,
  row606,
  row607,
  type SaleRecord,
  SUMMARY_607_COLUMNS,
  summaryRow607,
  toTxt,
} from "../src/lib/fiscal/dgiiTxtExporter.ts";
import { NO_PAYMENTS } from "../src/lib/fiscal/types.ts";

const RNC = "131880738";
const PERIOD = "202612";

const purchase: PurchaseRecord = {
  supplier_id: "401506254",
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

test("período AAAAMM", () => {
  assert.equal(isPeriod("202612"), true);
  assert.equal(isPeriod("202613"), false);
  assert.deepEqual(periodRange("202802"), { from: "2028-02-01", to: "2028-02-29" });
});

test("606: 23 columnas en el orden de la DGII", () => {
  assert.equal(FORMAT_606_COLUMNS.length, 23);
  assert.equal(row606(purchase).join("|"), "401506254|1|09|B0100000123||20261203|20261205||1000.00|1000.00|180.00||||180.00||||||||02");
  const withheld = row606({ ...purchase, services_cents: 50000, itbis_withheld_cents: 18000, isr_retention_type: 2, isr_withheld_cents: 5000, itbis_to_cost_cents: 1000 });
  assert.equal(withheld.length, 23);
  assert.deepEqual([withheld[7], withheld[9], withheld[11], withheld[13], withheld[14], withheld[16], withheld[17]], ["500.00", "1500.00", "180.00", "10.00", "170.00", "02", "50.00"]);
});

test("606: rechaza lo que la DGII rechazaría", () => {
  assert.throws(() => row606({ ...purchase, supplier_id: "123" }), /RNC/);
  assert.throws(() => row606({ ...purchase, ncf: "B0200000001" }), /consumo/);
  assert.throws(() => row606({ ...purchase, itbis_withheld_cents: 100, payment_date: null }), /fecha de pago/);
  assert.throws(() => row606({ ...purchase, itbis_withheld_cents: 18001 }), /retenido/);
  assert.throws(() => row606({ ...purchase, isr_withheld_cents: 100 }), /tipo de retención/);
  assert.throws(() => row606({ ...purchase, ncf: "B0400000001" }), /modifica/);
  assert.throws(() => row606({ ...purchase, goods_cents: 100_000_000_000 }), /posiciones/);
});

test("606 en modo electrónico: solo compras con serie B", () => {
  const purchases = [purchase, { ...purchase, ncf: "E310000000009" }, { ...purchase, ncf: "E430000000001" }];
  assert.equal(export606({ rnc: RNC, period: PERIOD, mode: "TRADITIONAL", purchases }).rows.length, 3);
  const electronic = export606({ rnc: RNC, period: PERIOD, mode: "ELECTRONIC", purchases });
  assert.deepEqual(electronic.rows.map((r) => r[3]), ["B0100000123"]);
  assert.match(electronic.warnings.join(), /E43/);
  const repeated = export606({ rnc: RNC, period: PERIOD, mode: "TRADITIONAL", purchases: [purchase, purchase] });
  assert.match(repeated.errors[0].message, /repetido/);
});

const sale: SaleRecord = {
  buyer_id: "401506254",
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
  payments: { ...NO_PAYMENTS, cash: 5000, transfer: 6800 },
};

test("607: detalle, retenciones y formas de pago", () => {
  assert.equal(FORMAT_607_COLUMNS.length, 23);
  assert.equal(row607(sale).join("|"), "401506254|1|B0100000045||01|20261210||100.00|18.00||||||||50.00|68.00|||||");
  assert.throws(() => row607({ ...sale, payments: { ...NO_PAYMENTS, cash: 1 } }), /formas de pago/);
  assert.throws(() => row607({ ...sale, itbis_withheld_cents: 100 }), /fecha de retención/);
  assert.throws(() => row607({ ...sale, ncf: "E310000000001" }), /serie B/);
  assert.throws(() => row607({ ...sale, buyer_id: null }), /RNC/);
});

test("607: consumo menor de RD$250,000 va resumido y el mayor en el detalle", () => {
  const small = { ...sale, buyer_id: null, ncf: "B0200000001" };
  const limit = { ...sale, ncf: "B0200000003", amount_cents: 250_000_00, itbis_cents: 0, payments: { ...NO_PAYMENTS, card: 250_000_00 } };
  const below = { ...limit, buyer_id: null, ncf: "B0200000004", amount_cents: 249_999_99, payments: { ...NO_PAYMENTS, card: 249_999_99 } };
  const result = export607({ rnc: RNC, period: PERIOD, mode: "TRADITIONAL", sales: [sale, small, { ...small, ncf: "B0200000002" }, limit, below] });
  assert.deepEqual(result.rows.map((r) => r[2]), ["B0100000045", "B0200000003"]);
  assert.equal(result.required, true);
  assert.equal(result.consumer_summary.count, 3);
  assert.equal(result.consumer_summary.total_cents, 11800 * 2 + 249_999_99);
  const row = summaryRow607(result.consumer_summary);
  assert.equal(row.length, SUMMARY_607_COLUMNS.length);
  assert.deepEqual(row.slice(0, 3), ["3", "250199.99", "36.00"]);
});

test("607 en modo electrónico: deja de ser obligatorio", () => {
  const none = export607({ rnc: RNC, period: PERIOD, mode: "ELECTRONIC", sales: [{ ...sale, ncf: "E310000000001" }] });
  assert.deepEqual([none.required, none.rows.length, none.warnings.length], [false, 0, 0]);
  assert.equal(export607({ rnc: RNC, period: PERIOD, mode: "ELECTRONIC", sales: [sale] }).warnings.length, 1);
});

test("608 y archivo de texto", () => {
  const result = export608({ rnc: RNC, period: PERIOD, voids: [{ ncf: "B0100000007", invoice_date: "2026-12-10", void_code: "04" }] });
  assert.equal(result.file_name, "DGII_F_608_131880738_202612.TXT");
  assert.equal(toTxt(result, RNC), "608|131880738|202612|1\r\nB0100000007|20261210|04\r\n");
  assert.equal(toTxt(result, RNC, { controlLine: false }), "B0100000007|20261210|04\r\n");
  const bad = export608({ rnc: RNC, period: PERIOD, voids: [{ ncf: "E310000000001", invoice_date: "2026-12-10", void_code: "04" }] });
  assert.equal(bad.errors.length, 1);
});
