import assert from "node:assert/strict";
import { test } from "node:test";
import { accruedDaily, accruedHourly, customerTotals, isLow, isOverdue, orderBalance, periodRange, previousRange, receivablesByMonth, trendPercent, withSalesCustomers } from "../src/lib/business.ts";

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
  const item = { id: "1", name: "Harina", unit: "lb", stock_qty: 500, min_stock_qty: 500, unit_cost_cents: null, status: "active" as const, updated_at: "" };
  assert.equal(isLow(item), true);
  assert.equal(isLow({ ...item, stock_qty: 501 }), false);
  assert.equal(isLow({ ...item, min_stock_qty: 0, stock_qty: 0 }), false);
  assert.equal(isLow({ ...item, status: "inactive" }), false);
});

test("período anterior comparable", () => {
  assert.equal(previousRange("today", "2026-12-22"), null);
  assert.deepEqual(previousRange("7d", "2026-01-10"), { from: "2025-12-28", to: "2026-01-03" });
  assert.deepEqual(previousRange("month", "2026-01-15"), { from: "2025-12-01", to: "2025-12-15" });
  assert.deepEqual(previousRange("month", "2026-03-31"), { from: "2026-02-01", to: "2026-02-28" });
  assert.equal(trendPercent(110, 100), 10);
  assert.equal(trendPercent(-50, 100), -150);
  assert.equal(trendPercent(110, 0), null);
  assert.equal(trendPercent(110, null), null);
});

test("clientes por teléfono o por nombre", () => {
  const o = (customer_name: string, customer_phone: string | null, total_cents: number, status: "pending" | "cancelled" = "pending") => ({ customer_name, customer_phone, total_cents, status });
  assert.deepEqual(customerTotals([o("Ana", "809-111-2222", 100), o("Ana P.", "18091112222", 200), o("Luis", null, 50), o("luis ", null, 60), o("Eva", null, 900, "cancelled")]), [
    { name: "Ana", total_cents: 300 },
    { name: "Luis", total_cents: 110 },
  ]);
});

test("causado: cobrado más pedidos por cobrar", () => {
  const o = { ...order, created_at: "2026-12-22T02:00:00Z" }; // 21 dic, 10 p. m. en Santo Domingo
  const daily = [{ date: "2026-12-21", sales_cents: 500, expenses_cents: 100 }];
  assert.deepEqual(accruedDaily(daily, [o, { ...o, paid: true }], "2026-12-20", "2026-12-22"), [{ date: "2026-12-21", sales_cents: 1300, expenses_cents: 100 }]);
  assert.deepEqual(accruedDaily(daily, [o], "2026-12-22", "2026-12-22"), daily);
  assert.equal(daily[0].sales_cents, 500);
  assert.deepEqual(accruedHourly([], [o], "2026-12-21"), [{ hour: 22, sales_cents: 800, expenses_cents: 0 }]);
});

test("por cobrar según antigüedad", () => {
  const o = (scheduled_for: string) => ({ ...order, created_at: "2026-01-01T15:00:00Z", scheduled_for });
  const rows = receivablesByMonth([o("2027-01-05T15:00:00Z"), o("2026-11-22T15:00:00Z"), o("2026-11-21T15:00:00Z"), o("2026-10-01T15:00:00Z")], "2026-12-22");
  assert.deepEqual(rows.map((r) => r.month), ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  assert.deepEqual(rows.slice(3).map((r) => r.ages), [[0, 0, 800], [800, 800, 0], [800, 0, 0]]);
  const old = receivablesByMonth([o("2026-02-01T15:00:00Z")], "2026-12-22");
  assert.equal(old.length, 7);
  assert.deepEqual(old[0], { month: "", older: true, ages: [0, 0, 800] });
});

test("mejores clientes: pedidos más ventas de mostrador", () => {
  const fromOrders = [
    { name: "Ana", total_cents: 300 },
    { name: "Luis", total_cents: 110 },
  ];
  assert.deepEqual(
    withSalesCustomers(fromOrders, [
      { name: "luis", total_cents: 500 },
      { name: "  María   Peña ", total_cents: 200 },
      { name: "maría peña", total_cents: 50 },
      { name: "   ", total_cents: 999 },
    ]),
    [
      { name: "Luis", total_cents: 610 },
      { name: "Ana", total_cents: 300 },
      { name: "María Peña", total_cents: 250 },
    ],
  );
  // No cambia la lista de entrada.
  assert.equal(fromOrders[1].total_cents, 110);
});
