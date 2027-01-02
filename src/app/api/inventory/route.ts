import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { getDb, withTransaction } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { listInventoryItems, listRecentMovements } from "@/lib/inventory";
import { hundredthsToDecimal, parseQty } from "@/lib/quantity";
import type { RowDataPacket } from "mysql2/promise";

/** Insumos con existencias y mínimo, más los últimos movimientos. */
export async function GET(request: Request) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const db = await getDb();
    const [items, movements] = await Promise.all([listInventoryItems(db, businessId), listRecentMovements(db, businessId)]);
    return Response.json({ items, movements });
  } catch (error) {
    return handleError(error, "GET /api/inventory");
  }
}

/** Crea un insumo con existencia 0. Cuerpo: { name, unit, min_stock_qty } (cantidad como texto o número). */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { businessId } = session;
    const body = await readJson(request);
    const name = text(body.name, "el nombre del insumo", { max: 120 })!;
    const unit = text(body.unit, "la unidad", { max: 20 })!;
    const min = parseQty(typeof body.min_stock_qty === "number" || typeof body.min_stock_qty === "string" ? body.min_stock_qty : "0");
    if (min === null) throw new HttpError(400, "El mínimo debe ser un número igual o mayor que cero (máximo 2 decimales).");

    const id = await withTransaction(async (conn) => {
      const [dup] = await conn.query<RowDataPacket[]>(
        `SELECT id FROM inventory_items WHERE business_id = ? AND LOWER(name) = LOWER(?) LIMIT 1`,
        [businessId, name],
      );
      if (dup.length > 0) throw new HttpError(409, "Ya existe un insumo con ese nombre.");
      const newId = crypto.randomUUID();
      await conn.query(
        `INSERT INTO inventory_items (id, business_id, name, unit, stock_qty, min_stock_qty, status) VALUES (?, ?, ?, ?, 0.00, ?, 'active')`,
        [newId, businessId, name, unit, hundredthsToDecimal(min)],
      );
      return newId;
    });
    await recordAudit(session, "inventory.create", { entity: "inventory", id, detail: name });
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/inventory");
  }
}
