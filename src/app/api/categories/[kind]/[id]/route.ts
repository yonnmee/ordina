import type { ResultSetHeader } from "mysql2/promise";
import { recordAudit } from "@/lib/audit";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { CATEGORY_TABLE, parseKind } from "@/lib/categories";
import { getDb, isDuplicateKey } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { schemaFeatures } from "@/lib/schema";

/** Renombra o activa/desactiva una categoría; en gastos, is_supply la marca como compra de insumos. Nunca se borra: ventas, productos y gastos la usan. */
export async function PATCH(request: Request, ctx: { params: Promise<{ kind: string; id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { businessId } = session;
    const { kind: rawKind, id } = await ctx.params;
    const kind = parseKind(rawKind);
    if (!kind) throw new HttpError(404, "Tipo de categoría no válido.");
    const body = await readJson(request);
    const sets: string[] = [];
    const values: unknown[] = [];
    if (body.name !== undefined) {
      sets.push("name = ?");
      values.push(text(body.name, "el nombre de la categoría", { max: 80 }));
    }
    if (body.is_active !== undefined) {
      if (typeof body.is_active !== "boolean") throw new HttpError(400, "Estado no válido.");
      sets.push("is_active = ?");
      values.push(body.is_active);
    }
    if (body.is_supply !== undefined) {
      await getDb();
      if (kind !== "expense" || typeof body.is_supply !== "boolean" || !schemaFeatures().recipes) throw new HttpError(400, "Cambio no válido.");
      sets.push("is_supply = ?");
      values.push(body.is_supply);
    }
    if (sets.length === 0) throw new HttpError(400, "No hay cambios.");
    try {
      const [result] = await (await getDb()).query<ResultSetHeader>(
        `UPDATE ${CATEGORY_TABLE[kind]} SET ${sets.join(", ")} WHERE id = ? AND business_id = ?`,
        [...values, id, businessId],
      );
      if (result.affectedRows === 0) throw new HttpError(404, "Categoría no encontrada.");
    } catch (error) {
      if (isDuplicateKey(error)) throw new HttpError(409, "Ya existe una categoría con ese nombre.");
      throw error;
    }
    await recordAudit(session, "category.update", { entity: "category", id, detail: `${kind === "expense" ? "Gastos" : "Productos"}: ${[body.name !== undefined && "nombre", body.is_active !== undefined && (body.is_active ? "activada" : "desactivada"), body.is_supply !== undefined && "insumos"].filter(Boolean).join(", ")}` });
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
