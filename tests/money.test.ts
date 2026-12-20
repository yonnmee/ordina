import { test } from "node:test";
import assert from "node:assert/strict";
import { describeDifference, formatRD, parseRdToCents } from "../src/lib/money.ts";

test("parseRdToCents convierte desde el texto, sin flotantes", () => {
  assert.equal(parseRdToCents("75"), 7500);
  assert.equal(parseRdToCents("75.5"), 7550);
  assert.equal(parseRdToCents("75.50"), 7550);
  assert.equal(parseRdToCents("1.10"), 110);
  assert.equal(parseRdToCents("0.07"), 7);
  assert.equal(parseRdToCents(".5"), 50);
  assert.equal(parseRdToCents("1,250.75"), 125075);
  assert.equal(parseRdToCents("RD$ 80"), 8000);
  assert.equal(parseRdToCents("0"), 0);
});

test("parseRdToCents rechaza montos no válidos", () => {
  assert.equal(parseRdToCents(""), null);
  assert.equal(parseRdToCents("1.234"), null);
  assert.equal(parseRdToCents("-5"), null);
  assert.equal(parseRdToCents("abc"), null);
  assert.equal(parseRdToCents("1e3"), null);
  assert.equal(parseRdToCents("12.3.4"), null);
});

test("formatRD y describeDifference", () => {
  assert.equal(formatRD(7550), "RD$ 75.50");
  assert.equal(formatRD(120000), "RD$ 1,200.00");
  assert.equal(formatRD(-505), "−RD$ 5.05");
  assert.equal(describeDifference(500), "+ Sobrante RD$ 5.00");
  assert.equal(describeDifference(-500), "− Faltante RD$ 5.00");
  assert.equal(describeDifference(0), "Cuadra");
});
