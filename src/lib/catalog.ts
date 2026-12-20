import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "./db";
import type { CatalogItem } from "./types";

export async function listCatalog(db: Queryable, { onlyActive = false } = {}): Promise<CatalogItem[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ci.id, ci.name, ci.category, COALESCE(pc.name, ci.category) AS category_name,
            ci.price_cents, ci.is_active, ci.updated_at
       FROM catalog_items ci LEFT JOIN product_categories pc ON pc.id = ci.category
      ${onlyActive ? "WHERE ci.is_active = TRUE AND COALESCE(pc.is_active, TRUE) = TRUE" : ""}
      ORDER BY category_name, ci.name`,
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    category: r.category,
    category_name: r.category_name,
    price_cents: num(r.price_cents),
    is_active: !!r.is_active,
    updated_at: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
  }));
}

/** "Empanada de queso" → "empanada-de-queso" */
export function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "producto";
}
