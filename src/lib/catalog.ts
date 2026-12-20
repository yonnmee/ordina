import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "./db";
import type { CatalogItem } from "./types";

export async function listCatalog(db: Queryable, { onlyActive = false } = {}): Promise<CatalogItem[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, name, category, price_cents, is_active, updated_at FROM catalog_items
      ${onlyActive ? "WHERE is_active = TRUE" : ""} ORDER BY category, name`,
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    category: r.category,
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
