import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "./db";
import type { Category, CategoryKind } from "./types";

export const CATEGORY_TABLE: Record<CategoryKind, string> = {
  product: "product_categories",
  expense: "expense_categories",
};

export function parseKind(value: string | null | undefined): CategoryKind | null {
  return value === "product" || value === "expense" ? value : null;
}

export async function listCategories(db: Queryable, kind: CategoryKind, { onlyActive = false } = {}): Promise<Category[]> {
  const table = CATEGORY_TABLE[kind];
  const usage =
    kind === "product"
      ? `(SELECT COUNT(*) FROM catalog_items ci WHERE ci.category = c.id)`
      : `(SELECT COUNT(*) FROM expenses e WHERE e.category = c.id)`;
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT c.id, c.name, c.is_active, ${usage} AS usage_count FROM ${table} c
      ${onlyActive ? "WHERE c.is_active = TRUE" : ""} ORDER BY c.name`,
  );
  return rows.map((r) => ({ id: r.id, name: r.name, is_active: !!r.is_active, usage_count: num(r.usage_count) }));
}

export async function getCategory(db: Queryable, kind: CategoryKind, id: string): Promise<Category | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, name, is_active FROM ${CATEGORY_TABLE[kind]} WHERE id = ?`,
    [id],
  );
  const r = rows[0];
  return r ? { id: r.id, name: r.name, is_active: !!r.is_active, usage_count: 0 } : null;
}
