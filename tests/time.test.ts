import { test } from "node:test";
import assert from "node:assert/strict";
import { dateRangeError, datesInRange, isBusinessDate } from "../src/lib/time.ts";

test("isBusinessDate solo acepta fechas reales", () => {
  assert.equal(isBusinessDate("2026-12-20"), true);
  assert.equal(isBusinessDate("2028-02-29"), true);
  for (const bad of ["2026-02-30", "2026-13-01", "0002-12-20", "20/12/2026", "", null]) assert.equal(isBusinessDate(bad), false);
});

test("dateRangeError valida el rango Desde – Hasta", () => {
  assert.equal(dateRangeError("2026-12-20", "2026-12-20"), null);
  assert.equal(dateRangeError("2026-01-01", "2026-12-31"), null);
  assert.match(dateRangeError("2026-12-21", "2026-12-20")!, /no puede ser después/);
  assert.match(dateRangeError("2026-12-20", "")!, /Elige una fecha/);
  assert.match(dateRangeError("2024-12-20", "2026-12-20")!, /un año/);
});

test("datesInRange incluye los dos extremos y cruza el mes", () => {
  assert.deepEqual(datesInRange("2026-12-30", "2027-01-02"), ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  assert.deepEqual(datesInRange("2026-12-20", "2026-12-20"), ["2026-12-20"]);
});
