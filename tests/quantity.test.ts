import { test } from "node:test";
import assert from "node:assert/strict";
import { decimalToHundredths, formatQty, hundredthsToDecimal, parseQty } from "../src/lib/quantity.ts";

test("parseQty convierte texto a centésimas", () => {
  assert.equal(parseQty("12"), 1200);
  assert.equal(parseQty("2.5"), 250);
  assert.equal(parseQty("2,5"), 250);
  assert.equal(parseQty(".75"), 75);
  assert.equal(parseQty("0"), 0);
  assert.equal(parseQty(3), 300);
});

test("parseQty rechaza negativos, vacíos y más de 2 decimales", () => {
  assert.equal(parseQty(""), null);
  assert.equal(parseQty("-1"), null);
  assert.equal(parseQty("1.234"), null);
  assert.equal(parseQty("abc"), null);
  assert.equal(parseQty("1000000.01"), null);
});

test("DECIMAL ida y vuelta", () => {
  assert.equal(decimalToHundredths("12.50"), 1250);
  assert.equal(decimalToHundredths("-3.00"), -300);
  assert.equal(decimalToHundredths("0.05"), 5);
  assert.equal(hundredthsToDecimal(1250), "12.50");
  assert.equal(hundredthsToDecimal(-305), "-3.05");
  assert.equal(formatQty(120000), "1,200");
});
