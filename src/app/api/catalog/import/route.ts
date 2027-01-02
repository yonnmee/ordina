import type { RowDataPacket } from "mysql2/promise";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { scopedId } from "@/lib/catalog";
import { findOrCreateProductCategory } from "@/lib/categories";
import { recordAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isCents } from "@/lib/money";

const MAX_ITEMS = 200;

/**
 * Importa varios productos de una vez (lo leído de un menú, lista de precios o factura).
 * Cuerpo: { items: [{ name, category, price_cents, sku?, existing_id? }] }.
 * Con existing_id se actualiza el precio de ese producto; sin él se crea uno nuevo. Todo o nada.
 */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { businessId } = session;
    const body = await readJson(request);
    if (!Array.isArray(body.items) || body.items.length === 0) throw new HttpError(400, "No hay productos para importar.");
    if (body.items.length > MAX_ITEMS) throw new HttpError(400, `Máximo ${MAX_ITEMS} productos por importación.`);

    const items = body.items.map((raw: unknown, i: number) => {
      const it = (raw ?? {}) as Record<string, unknown>;
      const where = `en la fila ${i + 1}`;
      const name = text(it.name, `el nombre ${where}`, { max: 150 })!;
      const category = text(it.category, `la categoría ${where}`, { max: 80 })!;
      const sku = text(it.sku, `el SKU ${where}`, { max: 60, required: false });
      if (!isCents(it.price_cents)) throw new HttpError(400, `El precio ${where} no es válido.`);
      const existingId = typeof it.existing_id === "string" && it.existing_id ? it.existing_id : null;
      return { name, category, sku, price: it.price_cents, existingId };
    });

    const summary = await withTransaction(async (conn) => {
      let created = 0;
      let updated = 0;
      for (const it of items) {
        if (it.existingId) {
          const [res] = await conn.query<RowDataPacket[]>(`SELECT id FROM catalog_items WHERE id = ? AND business_id = ?`, [it.existingId, businessId]);
          if (!res[0]) throw new HttpError(404, `"${it.name}" ya no existe en tu catálogo.`);
          await conn.query(`UPDATE catalog_items SET price_cents = ? WHERE id = ? AND business_id = ?`, [it.price, it.existingId, businessId]);
          updated++;
          continue;
        }
        if (it.sku) {
          const [dup] = await conn.query<RowDataPacket[]>(`SELECT id FROM catalog_items WHERE business_id = ? AND sku = ? LIMIT 1`, [businessId, it.sku]);
          if (dup[0]) throw new HttpError(409, `Ya tienes un producto con el SKU ${it.sku} ("${it.name}").`);
        }
        const category = await findOrCreateProductCategory(conn, businessId, it.category);
        let id = scopedId(it.name, businessId, 70);
        const [taken] = await conn.query<RowDataPacket[]>(`SELECT id FROM catalog_items WHERE id = ?`, [id]);
        if (taken[0]) id = `${scopedId(it.name, businessId, 60)}-${crypto.randomUUID().slice(0, 6)}`;
        await conn.query(
          `INSERT INTO catalog_items (id, business_id, name, sku, category, price_cents, is_active) VALUES (?, ?, ?, ?, ?, ?, TRUE)`,
          [id, businessId, it.name, it.sku, category, it.price],
        );
        created++;
      }
      return { created, updated };
    });
    await recordAudit(session, "catalog.import", { entity: "catalog", detail: `${summary.created} nuevos, ${summary.updated} con precio actualizado` });
    return Response.json(summary, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/catalog/import");
  }
}
