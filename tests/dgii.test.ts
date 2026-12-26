import assert from "node:assert/strict";
import { test } from "node:test";
import { dgiiAmount, dgiiDate, dgiiPeriod, idTypeOf, parseNcf, splitItbis } from "../src/lib/dgii.ts";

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
});

test("ITBIS incluido en el precio", () => {
  assert.deepEqual(splitItbis(11800, 18), { base_cents: 10000, itbis_cents: 1800 });
  assert.deepEqual(splitItbis(7500, 18), { base_cents: 6356, itbis_cents: 1144 });
  assert.deepEqual(splitItbis(7500, null), { base_cents: 7500, itbis_cents: 0 });
  assert.deepEqual(splitItbis(7500, 0), { base_cents: 7500, itbis_cents: 0 });
});
