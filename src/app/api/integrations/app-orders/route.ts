import type { RowDataPacket } from "mysql2/promise";
import { getDb, isDuplicateKey, num, withTransaction, type Queryable } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { centsToPlain, isCents } from "@/lib/money";
import { appOrderReference, formatOrderNumber } from "@/lib/labels";
import { nextOrderNumber } from "@/lib/orders";
import { schemaFeatures } from "@/lib/schema";
import { resolveWebhookBusiness } from "@/lib/web-orders";

/**
 * Recibe los pedidos web de UN negocio (el dueño de la llave).
 * Solo servidor a servidor: exige x-ordina-api-key y x-orders-webhook-secret (se generan en AJUSTES → Pedidos web).
 * El negocio sale de la llave, no del cuerpo.
 *
 * Cuerpo:
 * {
 *   external_order_id: string,            // lo genera la app; UNIQUE: un doble toque no duplica el pedido
 *   customer: { first_name, last_name?, phone },
 *   fulfillment: "recoger" | "delivery",
 *   delivery_address?: string,            // obligatorio si es delivery
 *   payment_method: "efectivo" | "transferencia",
 *   cash_tendered_cents?: number,         // "¿Con cuánto vas a pagar?" (solo efectivo)
 *   notes?: string,
 *   scheduled_for?: string,               // fecha y hora de entrega (ISO con zona, por ejemplo 2026-12-28T12:00:00-04:00)
 *   items: [{ product_id?, description, quantity, unit_price_cents }]
 * }
 *
 * Cada producto se busca en el catálogo de Ordina (por id o por nombre). Si existe y está activo,
 * se guardan el nombre y el precio de Ordina; si no, queda como producto libre con el precio de la app
 * y una nota para revisarlo. El pedido entra con canal 'app', estado 'pending' y abono 0.
 */

const MAX_ITEMS = 100;
const MAX_UNIT_PRICE_CENTS = 100_000_000; // 1,000,000.00 en la moneda del negocio

/** Minúsculas, sin acentos ni espacios dobles: "Cativía  de Yuca" → "cativia de yuca". */
function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

type CatalogRow = { id: string; name: string; price_cents: number; is_active: boolean };
type Line = { catalog_item_id: string | null; item_name: string; unit_price_cents: number; quantity: number };

async function resolveAppLines(db: Queryable, businessId: string, raw: unknown): Promise<{ lines: Line[]; warnings: string[] }> {
  if (!Array.isArray(raw) || raw.length === 0) throw new HttpError(400, "El pedido no trae productos.");
  if (raw.length > MAX_ITEMS) throw new HttpError(400, "Demasiados productos en un solo pedido.");

  const [rows] = await db.query<RowDataPacket[]>(`SELECT id, name, price_cents, is_active FROM catalog_items WHERE business_id = ?`, [businessId]);
  const byId = new Map<string, CatalogRow>();
  const byName = new Map<string, CatalogRow>();
  for (const r of rows) {
    const row = { id: String(r.id), name: String(r.name), price_cents: num(r.price_cents), is_active: !!r.is_active };
    byId.set(row.id, row);
    const key = normalize(row.name);
    // Si hay dos con el mismo nombre, gana el activo.
    if (!byName.has(key) || (!byName.get(key)!.is_active && row.is_active)) byName.set(key, row);
  }

  const warnings: string[] = [];
  const lines = (raw as Record<string, unknown>[]).map((item) => {
    if (!item || typeof item !== "object") throw new HttpError(400, "Producto no válido.");
    const quantity = item.quantity;
    if (!Number.isSafeInteger(quantity) || (quantity as number) < 1 || (quantity as number) > 1000) {
      throw new HttpError(400, "Cantidad no válida en un producto (de 1 a 1000).");
    }
    const description = text(item.description, "la descripción del producto", { max: 120 })!;
    const appPrice = item.unit_price_cents;
    if (!isCents(appPrice) || appPrice > MAX_UNIT_PRICE_CENTS) throw new HttpError(400, `Precio no válido en "${description}".`);
    const productId = typeof item.product_id === "string" ? item.product_id.trim().slice(0, 100) : "";

    const found = (productId && byId.get(productId)) || byName.get(normalize(description));
    if (found && found.is_active) {
      if (found.price_cents !== appPrice) {
        warnings.push(`${found.name}: en la app ${centsToPlain(appPrice)}, en Ordina ${centsToPlain(found.price_cents)}`);
      }
      return { catalog_item_id: found.id, item_name: found.name.slice(0, 120), unit_price_cents: found.price_cents, quantity: quantity as number };
    }
    warnings.push(`${description}: no está activo en el catálogo de Ordina (precio de la app)`);
    return { catalog_item_id: null, item_name: description, unit_price_cents: appPrice, quantity: quantity as number };
  });
  return { lines, warnings };
}

type Saved = { id: string; orderNumber: number | null };

async function findByExternalId(db: Queryable, businessId: string, externalId: string): Promise<Saved | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id${schemaFeatures().ordersNumber ? ", order_number" : ""} FROM orders WHERE business_id = ? AND external_order_id = ? LIMIT 1`,
    [businessId, externalId],
  );
  if (rows.length === 0) return null;
  return { id: String(rows[0].id), orderNumber: rows[0].order_number == null ? null : num(rows[0].order_number) };
}

/** reference: A-XXXXXX (siempre); order_number: "000124" (si la migración 007 está). */
const ok = ({ id, orderNumber }: Saved, duplicate: boolean) =>
  Response.json(
    {
      ok: true,
      id,
      reference: appOrderReference(id),
      order_number: orderNumber === null ? null : formatOrderNumber(orderNumber),
      duplicate,
    },
    { status: duplicate ? 200 : 201, headers: { "Cache-Control": "no-store" } },
  );

export async function POST(request: Request) {
  try {
    const businessId = await resolveWebhookBusiness(request);
    if (!businessId) {
      return Response.json({ error: "No autorizado." }, { status: 401 });
    }
    const db = await getDb();
    if (!schemaFeatures().ordersApp) {
      throw new HttpError(503, "La base de datos todavía no acepta pedidos de la app. Corre db/migrations/005_app_orders.sql.");
    }

    const body = await readJson(request);
    const externalId = body.external_order_id;
    if (typeof externalId !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(externalId)) {
      throw new HttpError(400, "external_order_id no es válido.");
    }

    // Idempotencia: si ya llegó, se devuelve el mismo pedido.
    const existing = await findByExternalId(db, businessId, externalId);
    if (existing) return ok(existing, true);

    const customer = (body.customer && typeof body.customer === "object" ? body.customer : {}) as Record<string, unknown>;
    const firstName = text(customer.first_name, "el nombre del cliente", { max: 80 })!;
    const lastName = text(customer.last_name, "el apellido del cliente", { max: 80, required: false });
    const customerName = [firstName, lastName].filter(Boolean).join(" ").slice(0, 120);
    const phone = text(customer.phone, "el teléfono", { max: 30 })!;
    if (!/^[0-9+\-\s().]{7,30}$/.test(phone) || phone.replace(/\D/g, "").length < 7) throw new HttpError(400, "El teléfono no es válido.");

    const fulfillment = body.fulfillment;
    if (fulfillment !== "recoger" && fulfillment !== "delivery") throw new HttpError(400, "Elige recoger o delivery.");
    const address = text(body.delivery_address, "la dirección", { max: 300, required: fulfillment === "delivery" });

    const paymentMethod = body.payment_method;
    if (paymentMethod !== "efectivo" && paymentMethod !== "transferencia") throw new HttpError(400, "Elige efectivo o transferencia.");
    let cashTendered: number | null = null;
    if (paymentMethod === "efectivo" && body.cash_tendered_cents !== undefined && body.cash_tendered_cents !== null && body.cash_tendered_cents !== 0) {
      if (!isCents(body.cash_tendered_cents) || body.cash_tendered_cents > 2_000_000_000) throw new HttpError(400, "El monto con el que paga no es válido.");
      cashTendered = body.cash_tendered_cents;
    }

    const notes = text(body.notes, "las notas", { max: 800, required: false });

    let scheduledFor: Date | null = null;
    if (body.scheduled_for !== undefined && body.scheduled_for !== null && body.scheduled_for !== "") {
      const date = typeof body.scheduled_for === "string" ? new Date(body.scheduled_for) : new Date(NaN);
      if (Number.isNaN(date.getTime())) throw new HttpError(400, "La fecha de entrega no es válida.");
      if (date.getTime() < Date.now() - 2 * 60 * 60 * 1000) throw new HttpError(400, "La fecha de entrega ya pasó.");
      if (date.getTime() > Date.now() + 120 * 24 * 60 * 60 * 1000) throw new HttpError(400, "La fecha de entrega es muy lejana.");
      scheduledFor = date;
    }

    try {
      const saved = await withTransaction(async (conn) => {
        const { lines, warnings } = await resolveAppLines(conn, businessId, body.items);
        const total = lines.reduce((sum, l) => sum + l.unit_price_cents * l.quantity, 0);
        if (!(total > 0)) throw new HttpError(400, "El total del pedido debe ser mayor que cero.");
        if (!Number.isSafeInteger(total) || total > 2_000_000_000) throw new HttpError(400, "El total es demasiado alto.");

        const fullNotes = [notes, warnings.length ? `Revisar precios: ${warnings.join("; ")}` : null]
          .filter(Boolean)
          .join("\n")
          .slice(0, 2000);

        const orderId = crypto.randomUUID();
        const orderNumber = await nextOrderNumber(conn, businessId); // primero el contador: evita bloqueos cruzados
        await conn.query(
          `INSERT INTO orders (id, business_id, channel, customer_name, customer_phone, scheduled_for, status, total_cents, deposit_cents, notes,
                               external_order_id, fulfillment, delivery_address, payment_method, cash_tendered_cents)
           VALUES (?, ?, 'app', ?, ?, ?, 'pending', ?, 0, ?, ?, ?, ?, ?, ?)`,
          [orderId, businessId, customerName, phone, scheduledFor, total, fullNotes || null, externalId, fulfillment, address, paymentMethod, cashTendered],
        );
        if (orderNumber !== null) await conn.query(`UPDATE orders SET order_number = ? WHERE id = ? AND business_id = ?`, [orderNumber, orderId, businessId]);
        for (const l of lines) {
          await conn.query(
            `INSERT INTO order_items (id, business_id, order_id, catalog_item_id, item_name, qty, unit_price_cents)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [crypto.randomUUID(), businessId, orderId, l.catalog_item_id, l.item_name, l.quantity, l.unit_price_cents],
          );
        }
        return { id: orderId, orderNumber };
      });
      return ok(saved, false);
    } catch (error) {
      // Dos envíos al mismo tiempo: el segundo choca con el índice único y devuelve el primero.
      if (isDuplicateKey(error, "external")) {
        const again = await findByExternalId(db, businessId, externalId);
        if (again) return ok(again, true);
      }
      throw error;
    }
  } catch (error) {
    return handleError(error, "POST /api/integrations/app-orders");
  }
}
