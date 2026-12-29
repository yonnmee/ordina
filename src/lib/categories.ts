import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "./db";
import { scopedId } from "./catalog";
import { schemaFeatures } from "./schema";
import type { Category, CategoryKind } from "./types";

export const CATEGORY_TABLE: Record<CategoryKind, string> = {
  product: "product_categories",
  expense: "expense_categories",
};

export function parseKind(value: string | null | undefined): CategoryKind | null {
  return value === "product" || value === "expense" ? value : null;
}

export async function listCategories(
  db: Queryable,
  businessId: string,
  kind: CategoryKind,
  { onlyActive = false } = {},
): Promise<Category[]> {
  const table = CATEGORY_TABLE[kind];
  const supply = kind === "expense" && schemaFeatures().recipes;
  const usage =
    kind === "product"
      ? `(SELECT COUNT(*) FROM catalog_items ci WHERE ci.category = c.id AND ci.business_id = c.business_id)`
      : `(SELECT COUNT(*) FROM expenses e WHERE e.category = c.id AND e.business_id = c.business_id)`;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT c.id, c.name, c.is_active${supply ? ", c.is_supply" : ""}, ${usage} AS usage_count FROM ${table} c
      WHERE c.business_id = ? ${onlyActive ? "AND c.is_active = TRUE" : ""} ORDER BY c.name`,
    [businessId],
  );
  return rows.map((r) => ({ id: r.id, name: r.name, is_active: !!r.is_active, usage_count: num(r.usage_count), ...(supply ? { is_supply: !!r.is_supply } : {}) }));
}

export async function getCategory(db: Queryable, businessId: string, kind: CategoryKind, id: string): Promise<Category | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, name, is_active FROM ${CATEGORY_TABLE[kind]} WHERE id = ? AND business_id = ?`,
    [id, businessId],
  );
  const r = rows[0];
  return r ? { id: r.id, name: r.name, is_active: !!r.is_active, usage_count: 0 } : null;
}

/**
 * Categoría "libre" de un producto: se busca por nombre (sin importar mayúsculas) y, si no existe, se crea.
 * Si estaba desactivada se vuelve a activar. Devuelve el id de la categoría.
 */
export async function findOrCreateProductCategory(db: Queryable, businessId: string, name: string): Promise<string> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, is_active FROM product_categories WHERE business_id = ? AND LOWER(name) = LOWER(?) LIMIT 1`,
    [businessId, name],
  );
  if (rows[0]) {
    if (!rows[0].is_active) await db.query(`UPDATE product_categories SET is_active = TRUE WHERE id = ? AND business_id = ?`, [rows[0].id, businessId]);
    return String(rows[0].id);
  }
  const id = scopedId(name, businessId);
  await db.query(`INSERT IGNORE INTO product_categories (id, business_id, name) VALUES (?, ?, ?)`, [id, businessId, name]);
  return id;
}
