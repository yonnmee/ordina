// Costo de los productos, consumo de insumos y ganancia. Funciones puras: las consultas están en recipes.ts y queries.ts.
import type { ProductCosts, ProfitSummary, RecipeLine } from "./types";

/** El consumo se calcula en milésimas de centésima (0.00001 de la unidad), para no perder las fracciones de cada venta. */
const FINE = 1000;

/** Costo en centavos de una unidad según su receta, o null si no hay receta o a algún insumo le falta el costo. */
export function recipeUnitCost(lines: Pick<RecipeLine, "qty" | "unit_cost_cents">[], recipeYield: number): number | null {
  if (lines.length === 0 || recipeYield < 1) return null;
  let total = 0; // centavos × 100, porque qty está en centésimas
  for (const l of lines) {
    if (l.unit_cost_cents === null) return null;
    total += l.qty * l.unit_cost_cents;
  }
  return Math.round(total / 100 / recipeYield);
}

/** Para cuántas unidades de un producto alcanza lo que hay en inventario: manda el insumo que se acaba primero. Null sin receta. */
export function unitsFromStock(costs: Pick<ProductCosts, "recipe" | "recipe_yield"> | undefined, stock: ReadonlyMap<string, number>): number | null {
  const lines = costs?.recipe.filter((l) => l.qty > 0) ?? [];
  if (!costs || lines.length === 0) return null;
  return Math.min(...lines.map((l) => Math.floor((Math.max(0, stock.get(l.inventory_item_id) ?? 0) * costs.recipe_yield) / l.qty)));
}

/** El costo escrito a mano manda; si no hay, el de la receta. */
export function toProductCosts(manual: number | null, recipeYield: number, recipe: RecipeLine[]): ProductCosts {
  const fromRecipe = recipeUnitCost(recipe, recipeYield);
  return { cost_cents: manual ?? fromRecipe, manual_cost_cents: manual, recipe_cost_cents: fromRecipe, recipe_yield: recipeYield, recipe };
}

/** Lo que gastan de un insumo `units` unidades vendidas, en milésimas de centésima. */
export function fineUsage(qty: number, recipeYield: number, units: number): number {
  return Math.round((qty * units * FINE) / recipeYield);
}

/**
 * Separa el consumo en lo que se descuenta ya (centésimas enteras, como guarda el inventario) y lo que queda pendiente
 * para la próxima venta. Así 100 ventas de 0.015 lb descuentan 1.50 lb, y no 2.00.
 */
export function settleUsage(usage: number, pending: number): { qty: number; pending: number } {
  const total = usage + pending;
  return { qty: Math.floor(total / FINE), pending: total % FINE };
}

/** Lo vendido de un producto (o de productos libres: id null), separado en lo que ya guardó su costo y lo que no. */
export type SoldRow = { catalog_item_id: string | null; name: string; cost_cents: number; costed_units: number; missing_units: number; missing_total_cents: number };

/**
 * Ganancia = ventas − costo de lo vendido − gastos, sin contar las compras de insumos: ya van dentro del costo.
 * Lo vendido sin costo guardado (ventas de antes) usa el costo actual del producto. Si a algún producto le falta,
 * `complete` es false y la pantalla muestra el balance en lugar de la ganancia.
 */
export function summarizeProfit(
  totals: { sales_total_cents: number; expenses_total_cents: number },
  sold: SoldRow[],
  currentCost: (id: string) => number | null,
  supplyExpenses: number,
): ProfitSummary {
  let cost = 0;
  let costed = 0;
  let free = 0;
  const missing: string[] = [];
  for (const r of sold) {
    cost += r.cost_cents;
    costed += r.costed_units;
    if (r.missing_units === 0) continue;
    if (r.catalog_item_id === null) {
      free += r.missing_total_cents;
      continue;
    }
    const now = currentCost(r.catalog_item_id);
    if (now === null) missing.push(r.name);
    else {
      cost += now * r.missing_units;
      costed += r.missing_units;
    }
  }
  return {
    complete: costed > 0 && missing.length === 0,
    cost_cents: cost,
    supply_expenses_cents: supplyExpenses,
    profit_cents: totals.sales_total_cents - cost - (totals.expenses_total_cents - supplyExpenses),
    missing_products: missing.sort((a, b) => a.localeCompare(b, "es")),
    free_sales_cents: free,
  };
}
