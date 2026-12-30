import assert from "node:assert/strict";
import { test } from "node:test";
import { fineUsage, recipeUnitCost, settleUsage, summarizeProfit, toProductCosts, unitsFromStock, type SoldRow } from "../src/lib/costs.ts";

const line = (qty: number, unit_cost_cents: number | null) => ({ inventory_item_id: "i", name: "Harina", unit: "lb", qty, unit_cost_cents });

test("costo de una unidad según la receta", () => {
  // 5 lb de harina a RD$ 40.00 y 2.5 lb de queso a RD$ 200.00, para 40 empanadas: 700 / 40 = RD$ 17.50
  assert.equal(recipeUnitCost([line(500, 4000), line(250, 20000)], 40), 1750);
  assert.equal(recipeUnitCost([], 1), null);
  assert.equal(recipeUnitCost([line(500, 4000), line(100, null)], 40), null);
});

test("el costo escrito a mano manda sobre la receta", () => {
  assert.equal(toProductCosts(2000, 40, [line(500, 4000)]).cost_cents, 2000);
  assert.equal(toProductCosts(0, 40, [line(500, 4000)]).cost_cents, 0);
  assert.equal(toProductCosts(null, 40, [line(500, 4000)]).cost_cents, 500);
  assert.equal(toProductCosts(null, 1, []).cost_cents, null);
});

test("las fracciones de cada venta no se pierden ni se redondean de más", () => {
  let stock = 0;
  let pending = 0;
  // 3 lb para 200 unidades = 0.015 lb cada una; 200 ventas de una unidad gastan 3 lb exactas.
  for (let i = 0; i < 200; i++) {
    const s = settleUsage(fineUsage(300, 200, 1), pending);
    stock += s.qty;
    pending = s.pending;
  }
  assert.equal(stock, 300);
  assert.equal(pending, 0);
});

const totals = { sales_total_cents: 100_000, expenses_total_cents: 40_000 };
const sold = (r: Partial<SoldRow>): SoldRow => ({ catalog_item_id: "p", name: "Empanada", cost_cents: 0, costed_units: 0, missing_units: 0, missing_total_cents: 0, ...r });

test("la ganancia resta el costo y no cuenta dos veces las compras de insumos", () => {
  const p = summarizeProfit(totals, [sold({ cost_cents: 35_000, costed_units: 10 })], () => null, 30_000);
  assert.equal(p.complete, true);
  assert.equal(p.profit_cents, 100_000 - 35_000 - 10_000);
});

test("una venta de antes usa el costo actual; si no hay, la ganancia queda incompleta", () => {
  const rows = [sold({ cost_cents: 5_000, costed_units: 2, missing_units: 3 })];
  assert.equal(summarizeProfit(totals, rows, () => 1_000, 0).cost_cents, 8_000);
  const p = summarizeProfit(totals, rows, () => null, 0);
  assert.equal(p.complete, false);
  assert.deepEqual(p.missing_products, ["Empanada"]);
});

test("productos libres: se avisan, pero no bloquean la ganancia", () => {
  const free = sold({ catalog_item_id: null, missing_units: 1, missing_total_cents: 700 });
  const p = summarizeProfit(totals, [sold({ cost_cents: 100, costed_units: 1 }), free], () => null, 0);
  assert.equal(p.complete, true);
  assert.equal(p.free_sales_cents, 700);
  assert.equal(summarizeProfit(totals, [free], () => null, 0).complete, false);
  assert.equal(summarizeProfit(totals, [], () => null, 0).complete, false);
});

test("unidades que alcanzan con lo que hay: manda el insumo que se acaba primero", () => {
  const costs = { recipe_yield: 40, recipe: [
    { ...line(500, null), inventory_item_id: "harina" },
    { ...line(250, null), inventory_item_id: "queso" },
  ] };
  assert.equal(unitsFromStock(costs, new Map([["harina", 1000], ["queso", 300]])), 48);
  // Sin existencias, vendido de más o insumo que ya no está: no alcanza.
  assert.equal(unitsFromStock(costs, new Map([["harina", 1000], ["queso", -50]])), 0);
  assert.equal(unitsFromStock(costs, new Map([["harina", 1000]])), 0);
  assert.equal(unitsFromStock({ recipe_yield: 1, recipe: [] }, new Map()), null);
  assert.equal(unitsFromStock(undefined, new Map()), null);
});
