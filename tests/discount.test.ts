import { test } from "node:test";
import assert from "node:assert/strict";
import {
  discountCents,
  discountNeedsAuthorization,
  isValidDiscountPercent,
  MAX_DISCOUNT_PERCENT,
} from "../src/lib/discount.ts";

test("discountCents redondea al centavo, sin flotantes", () => {
  assert.equal(discountCents(10000, 5), 500);
  assert.equal(discountCents(10000, 10), 1000);
  assert.equal(discountCents(12345, 5), 617);
  assert.equal(discountCents(12350, 5), 618); // 617.5 → 618
  assert.equal(discountCents(7550, 0), 0);
  assert.equal(discountCents(0, 10), 0);
});

test("hasta 5 % no pide admin; de 6 % a 10 % sí", () => {
  for (let p = 0; p <= 5; p++) assert.equal(discountNeedsAuthorization(p), false);
  for (let p = 6; p <= 10; p++) assert.equal(discountNeedsAuthorization(p), true);
});

test("el descuento máximo es 10 % y solo enteros", () => {
  assert.equal(MAX_DISCOUNT_PERCENT, 10);
  assert.equal(isValidDiscountPercent(10), true);
  assert.equal(isValidDiscountPercent(0), true);
  assert.equal(isValidDiscountPercent(11), false);
  assert.equal(isValidDiscountPercent(-1), false);
  assert.equal(isValidDiscountPercent(5.5), false);
  assert.equal(isValidDiscountPercent("5"), false);
});
