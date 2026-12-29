import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { fineUsage, type SoldRow, settleUsage, summarizeProfit, toProductCosts } from "./costs";
import { num, type Queryable } from "./db";
import { HttpError } from "./http";
import { isCents } from "./money";
import { decimalToHundredths, hundredthsToDecimal, parseQty } from "./quantity";
import { schemaFeatures } from "./schema";
import { getSettings } from "./settings";
import type { ProductCosts, ProfitSummary, RecipeLine } from "./types";

const MAX_RECIPE_LINES = 50;
const MAX_YIELD = 10_000;
const MAX_RECIPE_QTY = 1_000_000; // 10,000.00

const nullableCents = (value: unknown): number | null => (value === null || value === undefined ? null : num(value));

/**
 * Costo y receta de los productos dados (o de todos los del negocio). Los insumos se buscan aparte y no con JOIN:
 * en bases viejas sus ids pueden tener otra collation.
 */
export async function productCosts(db: Queryable, businessId: string, ids?: string[]): Promise<Map<string, ProductCosts>> {
  const costs = new Map<string, ProductCosts>();
  if (!schemaFeatures().recipes || ids?.length === 0) return costs;
  const [[products], [lines]] = await Promise.all([
    db.query<RowDataPacket[]>(
      `SELECT id, cost_cents, recipe_yield FROM catalog_items WHERE business_id = ?${ids ? " AND id IN (?)" : ""}`,
      ids ? [businessId, ids] : [businessId],
    ),
    db.query<RowDataPacket[]>(
      `SELECT catalog_item_id, inventory_item_id, qty FROM recipe_items WHERE business_id = ?${ids ? " AND catalog_item_id IN (?)" : ""}`,
      ids ? [businessId, ids] : [businessId],
    ),
  ]);
  const supplies = new Map<string, RowDataPacket>();
  if (lines.length > 0) {
    const [rows] = await db.query<RowDataPacket[]>(`SELECT id, name, unit, unit_cost_cents FROM inventory_items WHERE business_id = ? AND id IN (?)`, [
      businessId,
      [...new Set(lines.map((l) => String(l.inventory_item_id)))],
    ]);
    for (const r of rows) supplies.set(String(r.id), r);
  }
  const recipes = new Map<string, RecipeLine[]>();
  for (const l of lines) {
    const supply = supplies.get(String(l.inventory_item_id));
    if (!supply) continue;
    const list = recipes.get(l.catalog_item_id) ?? [];
    list.push({
      inventory_item_id: String(supply.id),
      name: supply.name,
      unit: supply.unit,
      qty: decimalToHundredths(l.qty),
      unit_cost_cents: nullableCents(supply.unit_cost_cents),
    });
    recipes.set(l.catalog_item_id, list);
  }
  for (const p of products) {
    const recipe = (recipes.get(p.id) ?? []).sort((a, b) => a.name.localeCompare(b.name, "es"));
    costs.set(p.id, toProductCosts(nullableCents(p.cost_cents), num(p.recipe_yield), recipe));
  }
  return costs;
}

export type CostInput = {
  /** undefined = no cambia; null = sin costo a mano (se usa el de la receta). */
  cost?: number | null;
  recipe?: { yield: number; lines: { inventory_item_id: string; qty: number; unit_cost_cents: number | null }[] };
};

/** Valida { cost_cents?, recipe?: { yield, lines: [{ inventory_item_id, qty, unit_cost_cents? }] } } del cuerpo de un producto. */
export function parseCostInput(body: Record<string, unknown>): CostInput {
  const input: CostInput = {};
  if (body.cost_cents !== undefined) {
    if (body.cost_cents !== null && !isCents(body.cost_cents)) throw new HttpError(400, "El costo no es válido.");
    input.cost = body.cost_cents;
  }
  if (body.recipe !== undefined) {
    const raw = (body.recipe ?? {}) as Record<string, unknown>;
    const recipeYield = raw.yield ?? 1;
    if (!Number.isSafeInteger(recipeYield) || (recipeYield as number) < 1 || (recipeYield as number) > MAX_YIELD) {
      throw new HttpError(400, "Escribe para cuántas unidades alcanza la receta (un número entero, desde 1).");
    }
    if (!Array.isArray(raw.lines) || raw.lines.length > MAX_RECIPE_LINES) throw new HttpError(400, `La receta admite hasta ${MAX_RECIPE_LINES} insumos.`);
    const seen = new Set<string>();
    const lines = (raw.lines as Record<string, unknown>[]).map((l) => {
      const id = l?.inventory_item_id;
      if (typeof id !== "string" || !id) throw new HttpError(400, "Elige el insumo en cada línea de la receta.");
      if (seen.has(id)) throw new HttpError(400, "Un insumo está repetido en la receta.");
      seen.add(id);
      const qty = typeof l.qty === "string" || typeof l.qty === "number" ? parseQty(l.qty) : null;
      if (qty === null || qty === 0 || qty > MAX_RECIPE_QTY) throw new HttpError(400, "Cada cantidad de la receta debe ser mayor que cero (máximo 2 decimales).");
      const unitCost = l.unit_cost_cents ?? null;
      if (unitCost !== null && !isCents(unitCost, { allowZero: false })) throw new HttpError(400, "El costo de un insumo de la receta no es válido.");
      return { inventory_item_id: id, qty, unit_cost_cents: unitCost };
    });
    input.recipe = { yield: recipeYield as number, lines };
  }
  if ((input.cost !== undefined || input.recipe) && !schemaFeatures().recipes) {
    throw new HttpError(409, "Los costos y las recetas todavía no están activos en la base de datos (falta la migración 017).");
  }
  return input;
}

/** Guarda costo y receta de un producto que ya existe en este negocio. La receta nueva reemplaza a la anterior. */
export async function saveCosts(conn: Queryable, businessId: string, productId: string, input: CostInput): Promise<void> {
  if (input.cost !== undefined) {
    await conn.query(`UPDATE catalog_items SET cost_cents = ? WHERE id = ? AND business_id = ?`, [input.cost, productId, businessId]);
  }
  if (!input.recipe) return;
  const { lines } = input.recipe;
  if (lines.length > 0) {
    const [found] = await conn.query<RowDataPacket[]>(`SELECT id FROM inventory_items WHERE business_id = ? AND id IN (?) ORDER BY id FOR UPDATE`, [
      businessId,
      lines.map((l) => l.inventory_item_id),
    ]);
    if (found.length !== lines.length) throw new HttpError(404, "Uno de los insumos de la receta ya no existe. Recarga la página.");
  }
  await conn.query(`UPDATE catalog_items SET recipe_yield = ? WHERE id = ? AND business_id = ?`, [input.recipe.yield, productId, businessId]);
  await conn.query(`DELETE FROM recipe_items WHERE business_id = ? AND catalog_item_id = ?`, [businessId, productId]);
  for (const l of lines) {
    await conn.query(`INSERT INTO recipe_items (id, business_id, catalog_item_id, inventory_item_id, qty) VALUES (?, ?, ?, ?, ?)`, [
      crypto.randomUUID(),
      businessId,
      productId,
      l.inventory_item_id,
      hundredthsToDecimal(l.qty),
    ]);
    if (l.unit_cost_cents !== null) await setSupplyCost(conn, businessId, l.inventory_item_id, l.unit_cost_cents);
  }
}

/** Último costo conocido por unidad de un insumo. Vacío o cero no borra el que ya tenía. */
export async function setSupplyCost(conn: Queryable, businessId: string, inventoryItemId: string, unitCost: number | null): Promise<void> {
  if (!schemaFeatures().recipes || !unitCost) return;
  await conn.query(`UPDATE inventory_items SET unit_cost_cents = ? WHERE id = ? AND business_id = ?`, [unitCost, inventoryItemId, businessId]);
}

/**
 * Después de insertar las líneas de una venta, en la misma transacción: guarda en cada línea lo que cuesta hoy el producto
 * y descuenta sus insumos. Nunca frena la venta: si la existencia no alcanza queda en negativo, señal de que falta
 * registrar una entrada o un conteo. Un producto sin receta no descuenta nada y uno sin costo queda sin costo.
 */
export async function applySaleCosts(conn: Queryable, businessId: string, saleId: string, shiftId: string): Promise<void> {
  if (!schemaFeatures().recipes) return;
  const [sold] = await conn.query<RowDataPacket[]>(
    `SELECT catalog_item_id, SUM(quantity) AS units FROM sale_items
      WHERE business_id = ? AND sale_id = ? AND catalog_item_id IS NOT NULL GROUP BY catalog_item_id`,
    [businessId, saleId],
  );
  const costs = await productCosts(conn, businessId, sold.map((r) => String(r.catalog_item_id)));
  const usage = new Map<string, number>();
  for (const r of sold) {
    const product = costs.get(r.catalog_item_id);
    if (!product) continue;
    if (product.cost_cents !== null) {
      await conn.query(`UPDATE sale_items SET unit_cost_cents = ? WHERE business_id = ? AND sale_id = ? AND catalog_item_id = ?`, [
        product.cost_cents,
        businessId,
        saleId,
        r.catalog_item_id,
      ]);
    }
    for (const l of product.recipe) {
      usage.set(l.inventory_item_id, (usage.get(l.inventory_item_id) ?? 0) + fineUsage(l.qty, product.recipe_yield, num(r.units)));
    }
  }
  if (usage.size === 0) return;
  // Siempre en el mismo orden, para que dos operaciones a la vez no se bloqueen entre sí.
  const [supplies] = await conn.query<RowDataPacket[]>(
    `SELECT id, stock_qty, pending_usage, unit_cost_cents FROM inventory_items
      WHERE business_id = ? AND id IN (?) AND status = 'active' ORDER BY id FOR UPDATE`,
    [businessId, [...usage.keys()]],
  );
  for (const s of supplies) {
    const { qty, pending } = settleUsage(usage.get(String(s.id))!, num(s.pending_usage));
    await conn.query(`UPDATE inventory_items SET stock_qty = ?, pending_usage = ? WHERE id = ? AND business_id = ?`, [
      hundredthsToDecimal(decimalToHundredths(s.stock_qty) - qty),
      pending,
      s.id,
      businessId,
    ]);
    if (qty > 0) await insertSaleMovement(conn, businessId, { itemId: s.id, shiftId, saleId, delta: -qty, unitCost: nullableCents(s.unit_cost_cents), notes: null });
  }
}

/** Al anular una venta, devuelve al inventario exactamente lo que esa venta descontó. */
export async function restoreSaleStock(conn: Queryable, businessId: string, saleId: string, shiftId: string): Promise<void> {
  if (!schemaFeatures().recipes) return;
  const [used] = await conn.query<RowDataPacket[]>(
    `SELECT inventory_item_id, SUM(qty_delta) AS delta, MAX(unit_cost_cents) AS unit_cost_cents FROM inventory_movements
      WHERE business_id = ? AND sale_id = ? AND movement_type = 'sale' GROUP BY inventory_item_id`,
    [businessId, saleId],
  );
  const back = new Map(used.map((r) => [String(r.inventory_item_id), { qty: -decimalToHundredths(r.delta), unitCost: nullableCents(r.unit_cost_cents) }]));
  if (back.size === 0) return;
  const [supplies] = await conn.query<RowDataPacket[]>(
    `SELECT id, stock_qty FROM inventory_items WHERE business_id = ? AND id IN (?) ORDER BY id FOR UPDATE`,
    [businessId, [...back.keys()]],
  );
  for (const s of supplies) {
    const { qty, unitCost } = back.get(String(s.id))!;
    if (qty <= 0) continue;
    await conn.query(`UPDATE inventory_items SET stock_qty = ? WHERE id = ? AND business_id = ?`, [
      hundredthsToDecimal(decimalToHundredths(s.stock_qty) + qty),
      s.id,
      businessId,
    ]);
    await insertSaleMovement(conn, businessId, { itemId: s.id, shiftId, saleId, delta: qty, unitCost, notes: "Venta anulada" });
  }
}

async function insertSaleMovement(
  conn: Queryable,
  businessId: string,
  m: { itemId: string; shiftId: string; saleId: string; delta: number; unitCost: number | null; notes: string | null },
): Promise<void> {
  await conn.query(
    `INSERT INTO inventory_movements (id, business_id, inventory_item_id, shift_id, movement_type, qty_delta, unit_cost_cents, sale_id, notes)
     VALUES (?, ?, ?, ?, 'sale', ?, ?, ?, ?)`,
    [crypto.randomUUID(), businessId, m.itemId, m.shiftId, hundredthsToDecimal(m.delta), m.unitCost, m.saleId, m.notes],
  );
}

/** Ganancia de los turnos dados (todos los canales, igual que el balance). Null si el negocio no lleva costos (AJUSTES) o falta la migración 017. */
export async function computeProfit(
  db: Queryable,
  businessId: string,
  shiftIds: string[],
): Promise<((totals: { sales_total_cents: number; expenses_total_cents: number }) => ProfitSummary) | null> {
  if (!schemaFeatures().recipes || !(await getSettings(db, businessId)).product_costs) return null;
  const [[rows], [supply]] = await Promise.all([
    db.query<RowDataPacket[]>(
      `SELECT si.catalog_item_id, MAX(si.item_name) AS name,
              SUM(CASE WHEN si.unit_cost_cents IS NOT NULL THEN si.unit_cost_cents * si.quantity ELSE 0 END) AS cost,
              SUM(CASE WHEN si.unit_cost_cents IS NOT NULL THEN si.quantity ELSE 0 END) AS costed_units,
              SUM(CASE WHEN si.unit_cost_cents IS NULL THEN si.quantity ELSE 0 END) AS missing_units,
              SUM(CASE WHEN si.unit_cost_cents IS NULL THEN si.line_total_cents ELSE 0 END) AS missing_total
         FROM sale_items si INNER JOIN sales s ON s.id = si.sale_id
        WHERE s.business_id = ? AND s.shift_id IN (?) AND s.status = 'paid'
        GROUP BY si.catalog_item_id`,
      [businessId, shiftIds],
    ),
    db.query<RowDataPacket[]>(
      `SELECT SUM(e.amount_cents) AS total
         FROM expenses e INNER JOIN expense_categories ec ON ec.id = e.category AND ec.business_id = e.business_id
        WHERE e.business_id = ? AND e.shift_id IN (?) AND e.status = 'active' AND ec.is_supply = TRUE`,
      [businessId, shiftIds],
    ),
  ]);
  const sold: SoldRow[] = rows.map((r) => ({
    catalog_item_id: r.catalog_item_id ?? null,
    name: r.name,
    cost_cents: num(r.cost),
    costed_units: num(r.costed_units),
    missing_units: num(r.missing_units),
    missing_total_cents: num(r.missing_total),
  }));
  const costs = await productCosts(db, businessId, sold.flatMap((r) => (r.catalog_item_id && r.missing_units > 0 ? [r.catalog_item_id] : [])));
  return (totals) => summarizeProfit(totals, sold, (id) => costs.get(id)?.cost_cents ?? null, num(supply[0]?.total));
}
