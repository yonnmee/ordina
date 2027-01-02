import { test } from "node:test";
import assert from "node:assert/strict";
import { categorySwatches, productInitial, SWATCH_COUNT, swatchIndex } from "../src/lib/swatch.ts";

test("swatchIndex es estable y queda dentro de la paleta", () => {
  for (const key of ["empanadas", "bebidas", "postres", "", "ñ"]) {
    const index = swatchIndex(key);
    assert.equal(index, swatchIndex(key));
    assert.ok(index >= 0 && index < SWATCH_COUNT);
  }
});

test("categorySwatches no repite color hasta llenar la paleta", () => {
  const ids = ["a", "b", "c", "d", "e", "f", "g", "h"];
  const colors = categorySwatches(ids);
  assert.equal(new Set(colors.values()).size, 8);
  // No depende del orden en que llegan.
  assert.deepEqual([...categorySwatches([...ids].reverse()).entries()].sort(), [...colors.entries()].sort());
  // Con más de 8 categorías se repiten, pero todas tienen color.
  assert.equal(categorySwatches([...ids, "i", "j"]).size, 10);
});

test("productInitial toma la primera letra o número", () => {
  assert.equal(productInitial("empanada de pollo"), "E");
  assert.equal(productInitial("  ñame frito"), "Ñ");
  assert.equal(productInitial("7up"), "7");
  assert.equal(productInitial("¡Oferta!"), "O");
  assert.equal(productInitial("  "), "•");
});
