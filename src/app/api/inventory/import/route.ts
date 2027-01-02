import type { RowDataPacket } from "mysql2/promise";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { getInventoryItem } from "@/lib/inventory";
import { isCents } from "@/lib/money";
import { hundredthsToDecimal, MAX_QTY_HUNDREDTHS, parseQty } from "@/lib/quantity";
import { getOpenShift } from "@/lib/queries";
import { setSupplyCost } from "@/lib/recipes";
import { INVENTORY_UNITS } from "@/lib/scan-types";

const MAX_LINES = 200;

/**
 * Registra las entradas de una factura de compra en una sola transacción.
 * Cuerpo: { notes?, lines: [{ item_id?, new_item?: { name, unit }, qty, unit_cost_cents? }] }.
 * Cada línea va a un insumo existente (item_id) o crea uno nuevo (new_item; si ya hay uno con ese nombre, se usa ese).
 * Igual que una entrada a mano: suma existencias y no crea gastos.
 */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { businessId } = session;
    const body = await readJson(request);
    if (!Array.isArray(body.lines) || body.lines.length === 0) throw new HttpError(400, "No hay líneas para registrar.");
    if (body.lines.length > MAX_LINES) throw new HttpError(400, `Máximo ${MAX_LINES} líneas por factura.`);
    const notes = text(body.notes, "la nota", { max: 255, required: false });

    const lines = body.lines.map((raw: unknown, i: number) => {
      const l = (raw ?? {}) as Record<string, unknown>;
      const where = `en la línea ${i + 1}`;
      const qty = typeof l.qty === "string" || typeof l.qty === "number" ? parseQty(l.qty) : null;
      if (qty === null || qty === 0) throw new HttpError(400, `La cantidad ${where} debe ser mayor que cero (máximo 2 decimales).`);
      let unitCost: number | null = null;
      if (l.unit_cost_cents !== undefined && l.unit_cost_cents !== null) {
        if (!isCents(l.unit_cost_cents)) throw new HttpError(400, `El costo ${where} no es válido.`);
        unitCost = l.unit_cost_cents;
      }
      if (typeof l.item_id === "string" && l.item_id) return { itemId: l.item_id, newItem: null, qty, unitCost };
      const n = (l.new_item ?? {}) as Record<string, unknown>;
      const name = text(n.name, `el nombre del insumo ${where}`, { max: 120 })!;
      const unit = text(n.unit, `la unidad ${where}`, { max: 20 })!;
      if (!(INVENTORY_UNITS as readonly string[]).includes(unit)) throw new HttpError(400, `La unidad ${where} no es válida.`);
      return { itemId: null, newItem: { name, unit }, qty, unitCost };
    });

    const result = await withTransaction(async (conn) => {
      const shift = await getOpenShift(conn, businessId);
      let created = 0;
      // Mismo orden que las ventas al bloquear insumos, para no trabarse con una venta que entra a la vez.
      const ids = lines.flatMap((l: { itemId: string | null }) => (l.itemId ? [l.itemId] : []));
      if (ids.length > 0) await conn.query(`SELECT id FROM inventory_items WHERE business_id = ? AND id IN (?) ORDER BY id FOR UPDATE`, [businessId, ids]);
      for (const line of lines) {
        let itemId = line.itemId;
        if (!itemId && line.newItem) {
          const [dup] = await conn.query<RowDataPacket[]>(
            `SELECT id FROM inventory_items WHERE business_id = ? AND LOWER(name) = LOWER(?) LIMIT 1`,
            [businessId, line.newItem.name],
          );
          if (dup[0]) itemId = String(dup[0].id);
          else {
            itemId = crypto.randomUUID();
            await conn.query(
              `INSERT INTO inventory_items (id, business_id, name, unit, stock_qty, min_stock_qty, status) VALUES (?, ?, ?, ?, 0.00, 0.00, 'active')`,
              [itemId, businessId, line.newItem.name, line.newItem.unit],
            );
            created++;
          }
        }
        const item = await getInventoryItem(conn, businessId, itemId!, { forUpdate: true });
        if (!item) throw new HttpError(404, "Uno de los insumos ya no existe. Recarga la página.");
        if (item.status !== "active") throw new HttpError(409, `${item.name} está desactivado.`);
        const next = item.stock_qty + line.qty;
        if (next > MAX_QTY_HUNDREDTHS * 10) throw new HttpError(400, `La existencia de ${item.name} sería demasiado alta.`);
        await conn.query(
          `INSERT INTO inventory_movements (id, business_id, inventory_item_id, shift_id, movement_type, qty_delta, unit_cost_cents, notes)
           VALUES (?, ?, ?, ?, 'purchase', ?, ?, ?)`,
          [crypto.randomUUID(), businessId, item.id, shift?.id ?? null, hundredthsToDecimal(line.qty), line.unitCost, notes],
        );
        await conn.query(`UPDATE inventory_items SET stock_qty = ? WHERE id = ? AND business_id = ?`, [hundredthsToDecimal(next), item.id, businessId]);
        await setSupplyCost(conn, businessId, item.id, line.unitCost);
      }
      return { lines: lines.length, created };
    });
    await recordAudit(session, "inventory.import", { entity: "inventory", detail: `${result.lines} líneas, ${result.created} insumos nuevos` });
    return Response.json(result, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/inventory/import");
  }
}
