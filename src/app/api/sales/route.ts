import type { RowDataPacket } from "mysql2/promise";
import { requireBusinessSession } from "@/lib/auth";
import { getDb, num, withTransaction } from "@/lib/db";
import { isManagerPassword } from "@/lib/accounts";
import { getSettings } from "@/lib/settings";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { resolveTransferBank } from "@/lib/banks";
import { discountCents, discountNeedsAuthorization, isValidDiscountPercent, MAX_DISCOUNT_PERCENT } from "@/lib/discount";
import { isCents } from "@/lib/money";
import { schemaFeatures } from "@/lib/schema";
import { getOpenShift, isUuid } from "@/lib/queries";
import { listSales } from "@/lib/sales";

/** Ventas de un turno (?shift_id=...; por defecto el turno abierto). */
export async function GET(request: Request) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const db = (await getDb());
    const param = new URL(request.url).searchParams.get("shift_id");
    let shiftId: string | null = null;
    if (param) {
      if (!isUuid(param)) throw new HttpError(400, "Turno no válido.");
      shiftId = param;
    } else {
      shiftId = (await getOpenShift(db, businessId))?.id ?? null;
    }
    return Response.json({ sales: shiftId ? await listSales(db, businessId, shiftId) : [] });
  } catch (error) {
    return handleError(error);
  }
}

type Line = { catalog_item_id: string | null; item_name: string; unit_price_cents: number; quantity: number };

/**
 * Registra una venta pagada en el turno abierto.
 * Cuerpo: { channel, customer_name (obligatorio en Mostrador), payment_method: 'cash'|'transfer'|'mixed', cash_cents?, transfer_cents?, transfer_bank?, note?,
 *           discount_percent?, admin_password?,
 *           items: [{ catalog_item_id, quantity } | { catalog_item_id: null, item_name, unit_price_cents, quantity }] }
 * Los precios de catálogo se toman de la base de datos, no del navegador.
 * Descuento: entero de 0 a 10 %. Más de 5 % exige admin_password (la contraseña de un OWNER o ADMIN de este negocio).
 * El servidor calcula el monto; total_cents, cash_cents y transfer_cents son lo cobrado, ya con el descuento.
 */
export async function POST(request: Request) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const body = await readJson(request);
    const channel = body.channel;
    const activeChannels = (await getSettings(await getDb(), businessId)).active_channels;
    if (channel !== "counter" && !(channel === "whatsapp" && activeChannels.includes("whatsapp"))) {
      throw new HttpError(400, "Elige el canal de la venta.");
    }
    // Mostrador exige el nombre del cliente, así la venta cuenta en "Mejores clientes". En WhatsApp es opcional.
    const customerName = text(body.customer_name, "el nombre del cliente", { max: 120, required: channel === "counter" });
    const method = body.payment_method;
    if (method !== "cash" && method !== "transfer" && method !== "mixed") {
      throw new HttpError(400, "Elige el método de pago.");
    }
    const note = text(body.note, "la nota", { max: 1000, required: false });
    if (!Array.isArray(body.items) || body.items.length === 0) throw new HttpError(400, "El carrito está vacío.");
    if (body.items.length > 100) throw new HttpError(400, "Demasiadas líneas en una sola venta.");

    const discountPercent = body.discount_percent ?? 0;
    if (!isValidDiscountPercent(discountPercent)) {
      throw new HttpError(400, `El descuento debe ser un porcentaje entero de 0 a ${MAX_DISCOUNT_PERCENT} %.`);
    }
    if (discountPercent > 0 && !schemaFeatures().salesDiscount) {
      throw new HttpError(409, "Los descuentos todavía no están activos en la base de datos (falta la migración 006).");
    }
    const discountAuthorized = discountNeedsAuthorization(discountPercent);
    if (discountAuthorized) {
      const password = typeof body.admin_password === "string" ? body.admin_password : "";
      if (!password) throw new HttpError(403, "Un descuento de más de 5 % necesita la autorización del admin.");
      if (password.length > 200 || !(await isManagerPassword(await getDb(), businessId, password))) {
        throw new HttpError(403, "Contraseña de admin incorrecta. El descuento no se autorizó.");
      }
    }

    const saleId = await withTransaction(async (conn) => {
      const shift = await getOpenShift(conn, businessId, { forUpdate: true });
      if (!shift) throw new HttpError(409, "No hay turno abierto. Abre uno en Flujo de caja.");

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
          `SELECT id, name, price_cents, is_active FROM catalog_items WHERE business_id = ? AND id IN (?)`,
          [businessId, ids],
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

      const subtotal = lines.reduce((sum, l) => sum + l.unit_price_cents * l.quantity, 0);
      if (!(subtotal > 0)) throw new HttpError(400, "El total de la venta debe ser mayor que cero.");
      if (!Number.isSafeInteger(subtotal) || subtotal > 2_000_000_000) throw new HttpError(400, "El total es demasiado alto.");
      const discount = discountCents(subtotal, discountPercent);
      const total = subtotal - discount;
      if (!(total > 0)) throw new HttpError(400, "El total de la venta debe ser mayor que cero.");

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

      const bank = await resolveTransferBank(conn, businessId, body.transfer_bank, transfer);
      const id = crypto.randomUUID();
      const columns: Record<string, unknown> = {
        id,
        business_id: businessId,
        shift_id: shift.id,
        channel,
        cash_cents: cash,
        transfer_cents: transfer,
        total_cents: total,
        status: "paid",
        note,
      };
      if (schemaFeatures().salesTransferBank) columns.transfer_bank = bank;
      if (schemaFeatures().salesCustomer) columns.customer_name = customerName;
      if (schemaFeatures().salesDiscount) {
        columns.discount_percent = discountPercent;
        columns.discount_cents = discount;
        columns.discount_authorized = discountAuthorized;
      }
      const names = Object.keys(columns);
      await conn.query(
        `INSERT INTO sales (${names.join(", ")}) VALUES (${names.map(() => "?").join(", ")})`,
        Object.values(columns),
      );
      for (const l of lines) {
        await conn.query(
          `INSERT INTO sale_items (id, business_id, sale_id, catalog_item_id, item_name, unit_price_cents, quantity, line_total_cents)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [crypto.randomUUID(), businessId, id, l.catalog_item_id, l.item_name, l.unit_price_cents, l.quantity, l.unit_price_cents * l.quantity],
        );
      }
      return id;
    });
    return Response.json({ id: saleId }, { status: 201 });
  } catch (error) {
    return handleError(error);
  }
}
