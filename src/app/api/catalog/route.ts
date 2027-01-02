import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { listCatalog, scopedId } from "@/lib/catalog";
import { recordAudit } from "@/lib/audit";
import { findOrCreateProductCategory } from "@/lib/categories";
import { getDb, isDuplicateKey, withTransaction } from "@/lib/db";
import { isIndicator } from "@/lib/fiscal/tax";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isCents } from "@/lib/money";
import { parseCostInput, productCosts, saveCosts } from "@/lib/recipes";
import { schemaFeatures } from "@/lib/schema";

/** Catálogo del negocio de la sesión (?active=1 para solo los activos, como en VENTA). Completo y para quien administra, trae costo y receta. */
export async function GET(request: Request) {
  try {
    const { businessId, role } = await requireBusinessSession(request);
    const onlyActive = new URL(request.url).searchParams.get("active") === "1";
    const db = await getDb();
    if (onlyActive || !MANAGER_ROLES.includes(role)) return Response.json({ items: await listCatalog(db, businessId, { onlyActive }) });
    const [items, costs] = await Promise.all([listCatalog(db, businessId), productCosts(db, businessId)]);
    return Response.json({ items: items.map((i) => ({ ...i, costs: costs.get(i.id) })), recipes: schemaFeatures().recipes });
  } catch (error) {
    return handleError(error, "GET /api/catalog");
  }
}

/**
 * Crea un producto. Cuerpo: { name, category (texto libre), price_cents, sku?, is_active?, billing_indicator?,
 * cost_cents?, recipe?: { yield, lines: [{ inventory_item_id, qty, unit_cost_cents? }] } }.
 * La categoría se busca por nombre y, si no existe, se crea. El id lleva un sufijo del negocio.
 */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { businessId } = session;
    const body = await readJson(request);
    const name = text(body.name, "el nombre", { max: 150 })!;
    const categoryName = text(body.category, "la categoría", { max: 80 })!;
    const sku = text(body.sku, "el SKU", { max: 60, required: false });
    if (!isCents(body.price_cents)) throw new HttpError(400, "El precio no es válido.");
    const indicator = body.billing_indicator ?? 1;
    if (!isIndicator(indicator)) throw new HttpError(400, "Elige la tasa de ITBIS.");
    const isActive = body.is_active === undefined ? true : body.is_active === true;
    await getDb();
    const costs = parseCostInput(body);
    for (let attempt = 0; attempt < 5; attempt++) {
      const id = attempt === 0 ? scopedId(name, businessId, 70) : `${scopedId(name, businessId, 60)}-${crypto.randomUUID().slice(0, 4)}`;
      try {
        await withTransaction(async (conn) => {
          const category = await findOrCreateProductCategory(conn, businessId, categoryName);
          await conn.query(
            `INSERT INTO catalog_items (id, business_id, name, sku, category, price_cents, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [id, businessId, name, sku, category, body.price_cents, isActive],
          );
          if (schemaFeatures().fiscal) await conn.query(`UPDATE catalog_items SET billing_indicator = ? WHERE id = ? AND business_id = ?`, [indicator, id, businessId]);
          await saveCosts(conn, businessId, id, costs);
        });
        await recordAudit(session, "catalog.create", { entity: "catalog", id, detail: name });
        return Response.json({ id }, { status: 201 });
      } catch (error) {
        if (isDuplicateKey(error, "uq_catalog_business_sku")) throw new HttpError(409, "Ya tienes un producto con ese SKU.");
        if (!isDuplicateKey(error)) throw error;
      }
    }
    throw new HttpError(409, "No se pudo crear el producto. Intenta con otro nombre.");
  } catch (error) {
    return handleError(error, "POST /api/catalog");
  }
}
