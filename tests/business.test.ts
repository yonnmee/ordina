import assert from "node:assert/strict";
import { test } from "node:test";
import { isLow, isOverdue, orderBalance, periodRange } from "../src/lib/business.ts";

const order = { status: "pending" as const, paid: false, total_cents: 1000, deposit_cents: 200, scheduled_for: null as string | null };
const now = Date.parse("2026-12-22T15:00:00Z");

test("saldo de un pedido", () => {
  assert.equal(orderBalance(order), 800);
  assert.equal(orderBalance({ ...order, paid: true }), 0);
  assert.equal(orderBalance({ ...order, status: "cancelled" }), 0);
});

test("pedido vencido", () => {
  assert.equal(isOverdue(order, now), false);
  assert.equal(isOverdue({ ...order, scheduled_for: "2026-12-22T14:00:00Z" }, now), true);
  assert.equal(isOverdue({ ...order, scheduled_for: "2026-12-22T16:00:00Z" }, now), false);
  assert.equal(isOverdue({ ...order, status: "delivered" }, now), true);
  assert.equal(isOverdue({ ...order, status: "delivered", paid: true }, now), false);
});

test("períodos", () => {
  assert.deepEqual(periodRange("today", "2026-12-22"), { from: "2026-12-22", to: "2026-12-22" });
  assert.deepEqual(periodRange("7d", "2026-01-03"), { from: "2025-12-28", to: "2026-01-03" });
  assert.deepEqual(periodRange("month", "2026-12-22"), { from: "2026-12-01", to: "2026-12-22" });
});

test("stock bajo", () => {
  const item = { id: "1", name: "Harina", unit: "lb", stock_qty: 500, min_stock_qty: 500, status: "active" as const, updated_at: "" };
  assert.equal(isLow(item), true);
  assert.equal(isLow({ ...item, stock_qty: 501 }), false);
  assert.equal(isLow({ ...item, min_stock_qty: 0, stock_qty: 0 }), false);
  assert.equal(isLow({ ...item, status: "inactive" }), false);
});
