import type { ResultSetHeader } from "mysql2/promise";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb, withTransaction } from "@/lib/db";
import { deleteSequence } from "@/lib/fiscal/ncfService";
import { handleError, HttpError, readJson } from "@/lib/http";
import { isUuid } from "@/lib/queries";

/** Activa o desactiva una secuencia, o cambia desde cuántos comprobantes avisa. El rango no se edita. */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Secuencia no encontrada.");
    const body = await readJson(request);
    const sets: string[] = [];
    const values: unknown[] = [];
    if (typeof body.is_active === "boolean") {
      sets.push("is_active = ?");
      values.push(body.is_active);
    }
    if (body.alert_threshold !== undefined) {
      const n = body.alert_threshold;
      if (!Number.isSafeInteger(n) || (n as number) < 0 || (n as number) > 1_000_000) throw new HttpError(400, "El aviso debe ser un número entero.");
      sets.push("alert_threshold = ?");
      values.push(n);
    }
    if (sets.length === 0) throw new HttpError(400, "No hay cambios.");
    const [result] = await (await getDb()).query<ResultSetHeader>(`UPDATE ncf_sequences SET ${sets.join(", ")} WHERE id = ? AND business_id = ?`, [
      ...values,
      id,
      session.businessId,
    ]);
    if (result.affectedRows === 0) throw new HttpError(404, "Secuencia no encontrada.");
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "PATCH /api/fiscal/sequences/[id]");
  }
}

export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Secuencia no encontrada.");
    await withTransaction((conn) => deleteSequence(conn, session.businessId, id));
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "DELETE /api/fiscal/sequences/[id]");
  }
}
