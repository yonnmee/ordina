import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { auditMoney, recordAudit } from "@/lib/audit";
import { findOrCreateProductCategory } from "@/lib/categories";
import { getDb, isDuplicateKey, withTransaction } from "@/lib/db";
import { isIndicator } from "@/lib/fiscal/tax";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isCents } from "@/lib/money";
import { parseCostInput, saveCosts } from "@/lib/recipes";
import { schemaFeatures } from "@/lib/schema";

/** Edita nombre, categoría (texto libre), SKU, precio, ITBIS (billing_indicator), is_active, cost_cents o recipe (ver POST /api/catalog). */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { businessId } = session;
    const { id } = await ctx.params;
    const body = await readJson(request);
    await getDb();
    const sets: string[] = [];
    const values: unknown[] = [];
    if (body.name !== undefined) {
      sets.push("name = ?");
      values.push(text(body.name, "el nombre", { max: 150 }));
    }
    if (body.sku !== undefined) {
      sets.push("sku = ?");
      values.push(text(body.sku, "el SKU", { max: 60, required: false }));
    }
    if (body.price_cents !== undefined) {
      if (!isCents(body.price_cents)) throw new HttpError(400, "El precio no es válido.");
      sets.push("price_cents = ?");
      values.push(body.price_cents);
    }
    if (body.billing_indicator !== undefined && schemaFeatures().fiscal) {
      if (!isIndicator(body.billing_indicator)) throw new HttpError(400, "Elige la tasa de ITBIS.");
      sets.push("billing_indicator = ?");
      values.push(body.billing_indicator);
    }
    if (body.is_active !== undefined) {
      if (typeof body.is_active !== "boolean") throw new HttpError(400, "Estado no válido.");
      sets.push("is_active = ?");
      values.push(body.is_active);
    }
    const categoryName = body.category !== undefined ? text(body.category, "la categoría", { max: 80 })! : null;
    const costs = parseCostInput(body);
    if (sets.length === 0 && categoryName === null && costs.cost === undefined && !costs.recipe) throw new HttpError(400, "No hay cambios.");
    await withTransaction(async (conn) => {
      if (categoryName !== null) {
        sets.push("category = ?");
        values.push(await findOrCreateProductCategory(conn, businessId, categoryName));
      }
      const [found] = await conn.query<RowDataPacket[]>(`SELECT id FROM catalog_items WHERE id = ? AND business_id = ? FOR UPDATE`, [id, businessId]);
      if (!found[0]) throw new HttpError(404, "Producto no encontrado.");
      if (sets.length > 0) await conn.query(`UPDATE catalog_items SET ${sets.join(", ")} WHERE id = ? AND business_id = ?`, [...values, id, businessId]);
      await saveCosts(conn, businessId, id, costs);
    }).catch((error) => {
      if (isDuplicateKey(error, "uq_catalog_business_sku")) throw new HttpError(409, "Ya tienes un producto con ese SKU.");
      throw error;
    });
    const changed = [
      body.name !== undefined && `nombre: ${String(body.name).slice(0, 60)}`,
      body.price_cents !== undefined && `precio: ${await auditMoney(businessId, body.price_cents as number)}`,
      body.is_active !== undefined && (body.is_active ? "activado" : "desactivado"),
      body.category !== undefined && "categoría",
      body.sku !== undefined && "SKU",
      body.billing_indicator !== undefined && "ITBIS",
      (costs.cost !== undefined || !!costs.recipe) && "costos o receta",
    ].filter(Boolean);
    await recordAudit(session, "catalog.update", { entity: "catalog", id, detail: changed.join(", ") });
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "PATCH /api/catalog/[id]");
  }
}

/**
 * Borra un producto que nunca se vendió ni se pidió. Si ya tiene ventas o pedidos no se borra
 * (el historial lo usa): se desactiva con PATCH { is_active: false }.
 */
export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { businessId } = session;
    const { id } = await ctx.params;
    const db = await getDb();
    const [used] = await db.query<RowDataPacket[]>(
      `SELECT (SELECT COUNT(*) FROM sale_items WHERE business_id = ? AND catalog_item_id = ?) +
              (SELECT COUNT(*) FROM order_items WHERE business_id = ? AND catalog_item_id = ?) AS n`,
      [businessId, id, businessId, id],
    );
    if (Number(used[0]?.n ?? 0) > 0) {
      throw new HttpError(409, "Este producto ya tiene ventas o pedidos. Desactívalo para que no aparezca en caja.");
    }
    await withTransaction(async (conn) => {
      if (schemaFeatures().recipes) await conn.query(`DELETE FROM recipe_items WHERE business_id = ? AND catalog_item_id = ?`, [businessId, id]);
      const [result] = await conn.query<ResultSetHeader>(`DELETE FROM catalog_items WHERE id = ? AND business_id = ?`, [id, businessId]);
      if (result.affectedRows === 0) throw new HttpError(404, "Producto no encontrado.");
    });
    await recordAudit(session, "catalog.delete", { entity: "catalog", id });
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "DELETE /api/catalog/[id]");
  }
}
