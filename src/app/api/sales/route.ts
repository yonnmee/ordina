import type { RowDataPacket } from "mysql2/promise";
import { requireAdmin } from "@/lib/auth";
import { getDb, num, withTransaction } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { resolveTransferBank } from "@/lib/banks";
import { isCents } from "@/lib/money";
import { schemaFeatures } from "@/lib/schema";
import { getOpenShift, isUuid } from "@/lib/queries";
import { listSales } from "@/lib/sales";

/** Ventas de un turno (?shift_id=...; por defecto el turno abierto). */
export async function GET(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const db = (await getDb());
    const param = new URL(request.url).searchParams.get("shift_id");
    let shiftId: string | null = null;
    if (param) {
      if (!isUuid(param)) throw new HttpError(400, "Turno no válido.");
      shiftId = param;
    } else {
      shiftId = (await getOpenShift(db))?.id ?? null;
    }
    return Response.json({ sales: shiftId ? await listSales(db, shiftId) : [] });
  } catch (error) {
    return handleError(error);
  }
}

type Line = { catalog_item_id: string | null; item_name: string; unit_price_cents: number; quantity: number };

/**
 * Registra una venta pagada en el turno abierto.
 * Cuerpo: { channel, payment_method: 'cash'|'transfer'|'mixed', cash_cents?, transfer_cents?, transfer_bank?, note?,
 *           items: [{ catalog_item_id, quantity } | { catalog_item_id: null, item_name, unit_price_cents, quantity }] }
 * Los precios de catálogo se toman de la base de datos, no del navegador.
 */
export async function POST(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const body = await readJson(request);
    const channel = body.channel;
    if (channel !== "counter" && channel !== "whatsapp") throw new HttpError(400, "Elige el canal de la venta.");
    const method = body.payment_method;
    if (method !== "cash" && method !== "transfer" && method !== "mixed") {
      throw new HttpError(400, "Elige el método de pago.");
    }
    const note = text(body.note, "la nota", { max: 1000, required: false });
    if (!Array.isArray(body.items) || body.items.length === 0) throw new HttpError(400, "El carrito está vacío.");
    if (body.items.length > 100) throw new HttpError(400, "Demasiadas líneas en una sola venta.");

    const saleId = await withTransaction(async (conn) => {
      const shift = await getOpenShift(conn, { forUpdate: true });
      if (!shift) throw new HttpError(409, "No hay turno abierto. Abre uno en AJUSTES.");

      // Precios vigentes del catálogo.
      const ids = [
        ...new Set(
          (body.items as Record<string, unknown>[])
            .map((i) => i?.catalog_item_id)
            .filter((v): v is string => typeof v === "string"),
        ),
      ];
      const catalog = new Map<string, { name: string; price_cents: number; is_active: boolean }>();
      if (ids.length > 0) {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT id, name, price_cents, is_active FROM catalog_items WHERE id IN (?)`,
          [ids],
        );
        for (const r of rows) catalog.set(r.id, { name: r.name, price_cents: num(r.price_cents), is_active: !!r.is_active });
      }

      const lines: Line[] = (body.items as Record<string, unknown>[]).map((raw) => {
        const quantity = raw?.quantity;
        if (!Number.isSafeInteger(quantity) || (quantity as number) < 1 || (quantity as number) > 1000) {
          throw new HttpError(400, "Cantidad no válida en el carrito.");
        }
        if (typeof raw.catalog_item_id === "string") {
          const item = catalog.get(raw.catalog_item_id);
          if (!item || !item.is_active) throw new HttpError(400, "Un producto del carrito ya no está disponible.");
          return { catalog_item_id: raw.catalog_item_id, item_name: item.name, unit_price_cents: item.price_cents, quantity: quantity as number };
        }
        if (raw.catalog_item_id !== null && raw.catalog_item_id !== undefined) {
          throw new HttpError(400, "Producto no válido.");
        }
        const name = text(raw.item_name, "el nombre del producto libre", { max: 150 })!;
        if (!isCents(raw.unit_price_cents)) throw new HttpError(400, "Precio no válido en el producto libre.");
        return { catalog_item_id: null, item_name: name, unit_price_cents: raw.unit_price_cents, quantity: quantity as number };
      });

      const total = lines.reduce((sum, l) => sum + l.unit_price_cents * l.quantity, 0);
      if (!(total > 0)) throw new HttpError(400, "El total de la venta debe ser mayor que cero.");
      if (!Number.isSafeInteger(total) || total > 2_000_000_000) throw new HttpError(400, "El total es demasiado alto.");

      let cash = 0;
      let transfer = 0;
      if (method === "cash") cash = total;
      else if (method === "transfer") transfer = total;
      else {
        if (!isCents(body.cash_cents) || !isCents(body.transfer_cents)) {
          throw new HttpError(400, "Escribe cuánto es en efectivo y cuánto por transferencia.");
        }
        cash = body.cash_cents;
        transfer = body.transfer_cents;
        if (cash + transfer !== total) {
          throw new HttpError(400, "Efectivo + transferencia debe ser igual al total.");
        }
      }

      const bank = await resolveTransferBank(conn, body.transfer_bank, transfer);
      const id = crypto.randomUUID();
      if (schemaFeatures().salesTransferBank) {
        await conn.query(
          `INSERT INTO sales (id, shift_id, channel, cash_cents, transfer_cents, total_cents, status, note, transfer_bank)
           VALUES (?, ?, ?, ?, ?, ?, 'paid', ?, ?)`,
          [id, shift.id, channel, cash, transfer, total, note, bank],
        );
      } else {
        await conn.query(
          `INSERT INTO sales (id, shift_id, channel, cash_cents, transfer_cents, total_cents, status, note)
           VALUES (?, ?, ?, ?, ?, ?, 'paid', ?)`,
          [id, shift.id, channel, cash, transfer, total, note],
        );
      }
      for (const l of lines) {
        await conn.query(
          `INSERT INTO sale_items (id, sale_id, catalog_item_id, item_name, unit_price_cents, quantity, line_total_cents)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [crypto.randomUUID(), id, l.catalog_item_id, l.item_name, l.unit_price_cents, l.quantity, l.unit_price_cents * l.quantity],
        );
      }
      return id;
    });
    return Response.json({ id: saleId }, { status: 201 });
  } catch (error) {
    return handleError(error);
  }
}
