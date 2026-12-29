import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "./db";
import { decimalToHundredths } from "./quantity";
import { schemaFeatures } from "./schema";
import type { InventoryItem, InventoryMovement } from "./types";

function iso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function toItem(r: RowDataPacket): InventoryItem {
  return {
    id: r.id,
    name: r.name,
    unit: r.unit,
    stock_qty: decimalToHundredths(r.stock_qty),
    min_stock_qty: decimalToHundredths(r.min_stock_qty),
    unit_cost_cents: r.unit_cost_cents === null || r.unit_cost_cents === undefined ? null : num(r.unit_cost_cents),
    status: r.status,
    updated_at: iso(r.updated_at),
  };
}

export async function listInventoryItems(db: Queryable, businessId: string): Promise<InventoryItem[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, name, unit, stock_qty, min_stock_qty, status, updated_at${schemaFeatures().recipes ? ", unit_cost_cents" : ""}
       FROM inventory_items WHERE business_id = ? ORDER BY status = 'inactive', name`,
    [businessId],
  );
  return rows.map(toItem);
}

export async function getInventoryItem(db: Queryable, businessId: string, id: string, { forUpdate = false } = {}): Promise<InventoryItem | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, name, unit, stock_qty, min_stock_qty, status, updated_at${schemaFeatures().recipes ? ", unit_cost_cents" : ""}
       FROM inventory_items WHERE id = ? AND business_id = ?${forUpdate ? " FOR UPDATE" : ""}`,
    [id, businessId],
  );
  return rows[0] ? toItem(rows[0]) : null;
}

export async function listRecentMovements(db: Queryable, businessId: string, limit = 40): Promise<InventoryMovement[]> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT m.id, m.inventory_item_id, i.name AS item_name, i.unit, m.movement_type, m.qty_delta,
            m.unit_cost_cents, m.notes, m.created_at
       FROM inventory_movements m INNER JOIN inventory_items i ON i.id = m.inventory_item_id AND i.business_id = m.business_id
      WHERE m.business_id = ?
      ORDER BY m.created_at DESC, m.id
      LIMIT ?`,
    [businessId, limit],
  );
  return rows.map((r) => ({
    id: r.id,
    inventory_item_id: r.inventory_item_id,
    item_name: r.item_name,
    unit: r.unit,
    movement_type: r.movement_type,
    qty_delta: decimalToHundredths(r.qty_delta),
    unit_cost_cents: r.unit_cost_cents === null || r.unit_cost_cents === undefined ? null : num(r.unit_cost_cents),
    notes: r.notes ?? null,
    created_at: iso(r.created_at),
  }));
}
