import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePersonName, withoutDigits } from "../src/lib/person-name.ts";

test("parsePersonName acepta letras, espacios, tildes y ñ", () => {
  assert.equal(parsePersonName("Yonathan"), "Yonathan");
  assert.equal(parsePersonName("  María   Peña "), "María Peña");
  assert.equal(parsePersonName("Mari\u0301a"), "María");
  assert.equal(parsePersonName("Ana-Lucía D'Óleo"), "Ana-Lucía D'Óleo");
});

test("parsePersonName rechaza números, símbolos y vacíos", () => {
  for (const value of ["13000.00", "13000", "Ana 2", "Ana2", "RD$", ".", "-", "", "   "]) {
    assert.equal(parsePersonName(value), null, value);
  }
});

test("withoutDigits quita solo los números", () => {
  assert.equal(withoutDigits("Ana 25 Peña"), "Ana  Peña");
  assert.equal(withoutDigits("María "), "María ");
});
