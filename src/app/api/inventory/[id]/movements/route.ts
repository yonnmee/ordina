import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { getInventoryItem } from "@/lib/inventory";
import { isCents } from "@/lib/money";
import { formatQty, hundredthsToDecimal, MAX_QTY_HUNDREDTHS, parseQty } from "@/lib/quantity";
import { getOpenShift, isUuid } from "@/lib/queries";
import { setSupplyCost } from "@/lib/recipes";

const KINDS = ["purchase", "waste", "adjustment"] as const;
type Kind = (typeof KINDS)[number];

/**
 * Registra un movimiento y actualiza la existencia en la misma transacción.
 * Cuerpo: { type: 'purchase' | 'waste' | 'adjustment', qty, unit_cost_cents?, notes? }
 * - purchase (entrada): suma qty y, si trae costo, ese pasa a ser el costo del insumo en las recetas.
 * - waste (salida): resta qty; no puede dejar la existencia en negativo (una venta sí: ver applySaleCosts).
 * - adjustment (conteo físico): qty es lo contado; se guarda la diferencia con la existencia.
 * Si hay turno abierto, el movimiento queda ligado a él (shift_id). No crea gastos ni ventas.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { businessId } = session;
    const { id } = await ctx.params;
    if (!isUuid(id)) throw new HttpError(404, "Insumo no encontrado.");
    const body = await readJson(request);
    const kind = body.type as Kind;
    if (!KINDS.includes(kind)) throw new HttpError(400, "Elige si es entrada, salida o conteo físico.");
    const rawQty = body.qty;
    if ((typeof rawQty !== "string" && typeof rawQty !== "number") || String(rawQty).trim() === "") {
      throw new HttpError(400, "Escribe la cantidad.");
    }
    const qty = parseQty(rawQty);
    if (qty === null) throw new HttpError(400, "La cantidad debe ser un número igual o mayor que cero (máximo 2 decimales).");
    if (kind !== "adjustment" && qty === 0) throw new HttpError(400, "La cantidad debe ser mayor que cero.");
    let unitCost: number | null = null;
    if (kind === "purchase" && body.unit_cost_cents !== undefined && body.unit_cost_cents !== null) {
      if (!isCents(body.unit_cost_cents)) throw new HttpError(400, "El costo por unidad no es válido.");
      unitCost = body.unit_cost_cents;
    }
    const notes = text(body.notes, "la nota", { max: 255, required: false });

    const result = await withTransaction(async (conn) => {
      const item = await getInventoryItem(conn, businessId, id, { forUpdate: true });
      if (!item) throw new HttpError(404, "Insumo no encontrado.");
      if (item.status !== "active") throw new HttpError(409, "Este insumo está desactivado.");

      let delta = 0;
      if (kind === "purchase") delta = qty;
      else if (kind === "waste") {
        if (qty > item.stock_qty) {
          throw new HttpError(400, `No hay suficiente ${item.name}: quedan ${formatQty(Math.max(item.stock_qty, 0))} ${item.unit}.`);
        }
        delta = -qty;
      } else delta = qty - item.stock_qty;

      if (delta === 0) return { changed: false, stock_qty: item.stock_qty, name: item.name };
      const next = item.stock_qty + delta;
      if (next > MAX_QTY_HUNDREDTHS * 10) throw new HttpError(400, "La existencia sería demasiado alta.");

      const shift = await getOpenShift(conn, businessId);
      await conn.query(
        `INSERT INTO inventory_movements (id, business_id, inventory_item_id, shift_id, movement_type, qty_delta, unit_cost_cents, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), businessId, id, shift?.id ?? null, kind, hundredthsToDecimal(delta), unitCost, notes],
      );
      await conn.query(`UPDATE inventory_items SET stock_qty = ? WHERE id = ? AND business_id = ?`, [hundredthsToDecimal(next), id, businessId]);
      await setSupplyCost(conn, businessId, id, unitCost);
      return { changed: true, stock_qty: next, name: item.name };
    });
    if (result.changed) {
      const label = { purchase: "Entrada", waste: "Salida", adjustment: "Conteo físico" }[kind];
      await recordAudit(session, "inventory.movement", { entity: "inventory", id, detail: `${label} de ${result.name}: ${formatQty(qty)}${notes ? `. ${notes}` : ""}` });
    }
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return handleError(error, "POST /api/inventory/[id]/movements");
  }
}
