import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "./db";
import { schemaFeatures } from "./schema";
import type { CatalogItem } from "./types";

export async function listCatalog(db: Queryable, businessId: string, { onlyActive = false } = {}): Promise<CatalogItem[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT ci.id, ci.name, ci.sku, ci.category, COALESCE(pc.name, ci.category) AS category_name,
            ci.price_cents, ${schemaFeatures().fiscal ? "ci.billing_indicator" : "1 AS billing_indicator"}, ci.is_active, ci.updated_at
       FROM catalog_items ci
       LEFT JOIN product_categories pc ON pc.id = ci.category AND pc.business_id = ci.business_id
      WHERE ci.business_id = ?
      ${onlyActive ? "AND ci.is_active = TRUE AND COALESCE(pc.is_active, TRUE) = TRUE" : ""}
      ORDER BY category_name, ci.name`,
    [businessId],
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    sku: r.sku ?? null,
    category: r.category,
    category_name: r.category_name,
    price_cents: num(r.price_cents),
    billing_indicator: num(r.billing_indicator) as CatalogItem["billing_indicator"],
    is_active: !!r.is_active,
    updated_at: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
  }));
}

/** "Producto de ejemplo" → "producto-de-ejemplo" */
export function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "producto";
}

/**
 * Id que no choca entre negocios: el nombre en minúsculas + 6 caracteres del business_id.
 * Los ids de productos, categorías y bancos son únicos en toda la base; este sufijo los separa por negocio.
 */
export function scopedId(name: string, businessId: string, maxBase = 60): string {
  return `${slugify(name).slice(0, maxBase)}-${businessId.replace(/-/g, "").slice(0, 6)}`;
}
