import type { ResultSetHeader } from "mysql2/promise";
import { requireAdmin } from "@/lib/auth";
import { getCategory } from "@/lib/categories";
import { getDb } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isCents } from "@/lib/money";

/** Edita nombre, categoría, precio o is_active. Nunca DELETE: sale_items lo referencia. */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await ctx.params;
    const body = await readJson(request);
    const db = await getDb();
    const sets: string[] = [];
    const values: unknown[] = [];
    if (body.name !== undefined) {
      sets.push("name = ?");
      values.push(text(body.name, "el nombre", { max: 150 }));
    }
    if (body.category !== undefined) {
      sets.push("category = ?");
      const category = text(body.category, "la categoría", { max: 80 })!;
      if (!(await getCategory(db, "product", category))) throw new HttpError(400, "Esa categoría no existe.");
      values.push(category);
    }
    if (body.price_cents !== undefined) {
      if (!isCents(body.price_cents)) throw new HttpError(400, "El precio no es válido.");
      sets.push("price_cents = ?");
      values.push(body.price_cents);
    }
    if (body.is_active !== undefined) {
      if (typeof body.is_active !== "boolean") throw new HttpError(400, "Estado no válido.");
      sets.push("is_active = ?");
      values.push(body.is_active);
    }
    if (sets.length === 0) throw new HttpError(400, "No hay cambios.");
    const [result] = await db.query<ResultSetHeader>(
      `UPDATE catalog_items SET ${sets.join(", ")} WHERE id = ?`,
      [...values, id],
    );
    if (result.affectedRows === 0) throw new HttpError(404, "Producto no encontrado.");
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
