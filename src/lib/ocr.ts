import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { listCategories } from "./categories";
import type { Queryable } from "./db";
import { isVisionConfigured, readWithVision } from "./google-vision";
import { HttpError, logServerError } from "./http";
import { listInventoryItems } from "./inventory";
import { buildRows, findDate, findInvoiceNumber, findSupplier, findTotal, guessCategory, looksLikeInvoice, matchName, parseInvoiceLines, parseMenu } from "./ocr-text";
import { MAX_QTY_HUNDREDTHS } from "./quantity";
import { reserveScan } from "./scan-usage";
import {
  INVENTORY_UNITS,
  SCAN_MAX_BYTES,
  SCAN_MIME_TYPES,
  type CatalogScanItem,
  type InventoryScanLine,
  type InventoryUnit,
  type ScanMimeType,
  type ScanResult,
  type ScanTarget,
} from "./scan-types";
import { businessDateToday } from "./time";

/**
 * Lectura de facturas, recibos, menús y listas de precios. Nada se guarda solo: la interfaz muestra lo leído
 * para que la persona lo revise. Aquí se valida lo leído y se pasa a centavos y centésimas.
 *
 * - Con GOOGLE_VISION_CREDENTIALS lee Google Cloud Vision (google-vision.ts) y ocr-text.ts ordena el texto.
 * - Si no, con ANTHROPIC_API_KEY lee Claude (visión + salida estructurada).
 * - Sin ninguna, la interfaz no muestra los botones de escanear.
 *
 * Cloudflare (delante de Azure) corta cada solicitud a los 100 s: la lectura tiene máximo 80 s (y contar un PDF, 15 s).
 * ORDINA_OCR_MODEL (opcional) cambia el modelo de Claude.
 */
/** Unas 5 páginas con mucho texto. Google ya corta en 5 páginas; un PDF largo en Claude cuesta varios dólares. */
const PDF_MAX_TOKENS = 50_000;
const MODEL = process.env.ORDINA_OCR_MODEL || "claude-opus-5-6";

/** Si el servidor puede leer documentos, con Google o con Claude. */
export function isOcrConfigured(): boolean {
  return isVisionConfigured() || isClaudeConfigured();
}

/** Claude necesita una API key de Anthropic real (sk-ant-…) o un token de acceso. */
function isClaudeConfigured(): boolean {
  return (process.env.ANTHROPIC_API_KEY ?? "").trim().startsWith("sk-ant-") || !!process.env.ANTHROPIC_AUTH_TOKEN;
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!isClaudeConfigured()) {
    throw new HttpError(503, "La lectura de documentos no está configurada en el servidor.");
  }
  if (!client) client = new Anthropic({ timeout: 80_000, maxRetries: 0 });
  return client;
}

export type ScanFile = { bytes: Buffer; mime: ScanMimeType; name: string | null };

/** Revisa tipo y tamaño de un archivo subido (FormData) y lo convierte a bytes. */
export async function readScanFile(value: FormDataEntryValue | null): Promise<ScanFile> {
  if (!value || typeof value === "string") throw new HttpError(400, "Sube una foto o un PDF.");
  if (value.size === 0) throw new HttpError(400, "El archivo está vacío.");
  if (value.size > SCAN_MAX_BYTES) throw new HttpError(413, "El archivo pesa más de 4 MB. Toma la foto de nuevo o sube un PDF más liviano.");
  const mime = (value.type || "").toLowerCase();
  if (!(SCAN_MIME_TYPES as readonly string[]).includes(mime)) {
    throw new HttpError(415, "Formato no compatible. Sube una foto (JPG, PNG, WEBP) o un PDF.");
  }
  const bytes = Buffer.from(await value.arrayBuffer());
  if (!looksLike(mime as ScanMimeType, bytes)) throw new HttpError(415, "El archivo no parece ser una imagen o un PDF válido.");
  const name = typeof value.name === "string" && value.name ? value.name.slice(0, 200) : null;
  return { bytes, mime: mime as ScanMimeType, name };
}

/** Firma de los primeros bytes: que un .exe renombrado a .pdf no llegue al modelo. */
function looksLike(mime: ScanMimeType, b: Buffer): boolean {
  const starts = (...sig: number[]) => sig.every((v, i) => b[i] === v);
  switch (mime) {
    case "application/pdf":
      return b.subarray(0, 1024).includes("%PDF-");
    case "image/jpeg":
      return starts(0xff, 0xd8, 0xff);
    case "image/png":
      return starts(0x89, 0x50, 0x4e, 0x47);
    case "image/gif":
      return starts(0x47, 0x49, 0x46);
    case "image/webp":
      return starts(0x52, 0x49, 0x46, 0x46) && b.subarray(8, 12).toString("ascii") === "WEBP";
  }
}

// ── Esquemas de salida (JSON Schema estricto: todo requerido, null cuando no aparece) ──

const nullableString = { type: ["string", "null"] };
const nullableNumber = { type: ["number", "null"] };

const SCHEMAS: Record<ScanTarget, Record<string, unknown>> = {
  catalog: {
    type: "object",
    additionalProperties: false,
    required: ["is_readable", "supplier", "items", "warnings"],
    properties: {
      is_readable: { type: "boolean" },
      supplier: nullableString,
      items: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "category", "sku", "price"],
          properties: { name: { type: "string" }, category: nullableString, sku: nullableString, price: nullableNumber },
        },
      },
      warnings: { type: "array", items: { type: "string" } },
    },
  },
  expense: {
    type: "object",
    additionalProperties: false,
    required: ["is_readable", "supplier", "date", "invoice_number", "description", "total", "category", "warnings"],
    properties: {
      is_readable: { type: "boolean" },
      supplier: nullableString,
      date: nullableString,
      invoice_number: nullableString,
      description: { type: "string" },
      total: nullableNumber,
      category: nullableString,
      warnings: { type: "array", items: { type: "string" } },
    },
  },
  inventory: {
    type: "object",
    additionalProperties: false,
    required: ["is_readable", "supplier", "date", "invoice_number", "lines", "warnings"],
    properties: {
      is_readable: { type: "boolean" },
      supplier: nullableString,
      date: nullableString,
      invoice_number: nullableString,
      lines: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "quantity", "unit", "unit_cost", "matches"],
          properties: {
            name: { type: "string" },
            quantity: nullableNumber,
            unit: nullableString,
            unit_cost: nullableNumber,
            matches: nullableString,
          },
        },
      },
      warnings: { type: "array", items: { type: "string" } },
    },
  },
};

const SYSTEM = `Eres el lector de documentos de Ordina, un sistema de punto de venta para pequeños negocios en República Dominicana y Latinoamérica.
Recibes la foto o el PDF de una factura, recibo, conduce, menú o lista de precios y extraes sus datos en el JSON pedido.

Reglas:
- Copia los nombres tal como aparecen, corrigiendo solo mayúsculas y errores evidentes de lectura. Escribe en español.
- Montos: número decimal en la moneda del documento, sin símbolos ni separadores de miles (RD$ 1,250.50 → 1250.5). Si un monto no se ve con claridad, usa null; nunca lo inventes.
- Fechas en formato AAAA-MM-DD. En República Dominicana las fechas se escriben día/mes/año.
- Ignora subtotales, ITBIS, descuentos y totales como si fueran productos: no son líneas.
- Si el documento no se puede leer o no es una factura, recibo ni lista de precios, pon is_readable en false y explica por qué en warnings.
- Usa warnings (frases cortas en español) para avisar de lo que la persona debe revisar: partes borrosas, montos dudosos, páginas cortadas.`;

function instructions(target: ScanTarget, ctx: Context): string {
  if (target === "catalog") {
    return `Extrae los productos que el negocio vende o podría vender, con su precio de venta.
Si el documento es una factura de compra a un proveedor, el precio es el costo unitario: úsalo igual, la persona lo ajustará.
category: agrupa cada producto en una categoría corta (por ejemplo, Bebidas, Postres). Prefiere estas categorías que el negocio ya usa: ${list(ctx.productCategories)}.
sku: el código del producto si aparece; si no, null. price: precio por unidad.`;
  }
  if (target === "expense") {
    return `Es un gasto del negocio. Extrae el proveedor, la fecha, el número de factura (NCF o número del recibo) y el total final pagado (con impuestos).
description: una frase corta que diga qué se compró (por ejemplo, "Harina, azúcar y aceite - Supermercado Bravo"), máximo 200 caracteres.
category: elige el nombre exacto de una de estas categorías de gasto del negocio, la que mejor encaje, o null si ninguna: ${list(ctx.expenseCategories)}.`;
  }
  return `Extrae cada línea de producto comprado para registrarla como entrada de inventario.
quantity: cantidad comprada. unit: una de lb, kg, l (litros), unit (unidades, cajas, paquetes, fundas), oz, g; null si no se sabe.
unit_cost: costo por unidad (si solo aparece el total de la línea, divídelo entre la cantidad).
matches: si la línea corresponde a uno de estos insumos que el negocio ya tiene, escribe su nombre exacto; si no, null: ${list(ctx.inventoryNames)}.`;
}

const list = (names: string[]) => (names.length ? names.map((n) => `"${n}"`).join(", ") : "(ninguna todavía)");

type Context = {
  productCategories: string[];
  expenseCategories: string[];
  expenseCategoryIds: Map<string, string>;
  inventoryNames: string[];
  inventoryIds: Map<string, string>;
};

async function loadContext(db: Queryable, businessId: string, target: ScanTarget): Promise<Context> {
  const ctx: Context = { productCategories: [], expenseCategories: [], expenseCategoryIds: new Map(), inventoryNames: [], inventoryIds: new Map() };
  if (target === "catalog") {
    ctx.productCategories = (await listCategories(db, businessId, "product", { onlyActive: true })).map((c) => c.name).slice(0, 100);
  } else if (target === "expense") {
    const cats = await listCategories(db, businessId, "expense", { onlyActive: true });
    ctx.expenseCategories = cats.map((c) => c.name).slice(0, 100);
    for (const c of cats) ctx.expenseCategoryIds.set(norm(c.name), c.id);
  } else {
    const items = (await listInventoryItems(db, businessId)).filter((i) => i.status === "active");
    ctx.inventoryNames = items.map((i) => i.name).slice(0, 300);
    for (const i of items) ctx.inventoryIds.set(norm(i.name), i.id);
  }
  return ctx;
}

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Google lee el texto y ocr-text.ts lo convierte en los mismos campos que pide SCHEMAS. */
async function readWithGoogle(target: ScanTarget, file: ScanFile, ctx: Context): Promise<Record<string, unknown>> {
  const { pages, skipped } = await readWithVision(file.bytes, file.mime);
  const { rows, confidence } = buildRows(pages);
  if (rows.length === 0) throw new HttpError(422, "No se pudo leer el documento. Intenta con una foto más clara.");
  const warnings: string[] = [];
  if (confidence < 0.8) warnings.push("La foto se ve poco clara: compara todos los datos con el papel.");
  if (skipped > 0) warnings.push(`Se leyeron las primeras 5 páginas; ${skipped === 1 ? "falta 1" : `faltan ${skipped}`}.`);
  const supplier = findSupplier(rows);

  if (target === "catalog") {
    if (looksLikeInvoice(rows)) {
      const lines = parseInvoiceLines(rows);
      if (lines.length > 0) {
        warnings.push("Es una factura de compra: el precio leído es lo que te costó. Cámbialo por tu precio de venta.");
        return { supplier, items: lines.map((l) => ({ name: l.name, category: null, sku: l.sku, price: l.unitCost })), warnings };
      }
    }
    return { supplier: null, items: parseMenu(rows, ctx.productCategories), warnings };
  }

  const today = businessDateToday();
  const head = { supplier, date: findDate(rows, today), invoice_number: findInvoiceNumber(rows) };
  const lines = parseInvoiceLines(rows);
  if (target === "expense") {
    const { total, sure } = findTotal(rows);
    if (total !== null && !sure) warnings.push("No encontré el total con claridad: puse el monto más alto. Compáralo con la factura.");
    const what = lines.slice(0, 3).map((l) => l.name).join(", ");
    const description = what ? `${what}${lines.length > 3 ? " y más" : ""}${supplier ? ` - ${supplier}` : ""}` : null;
    return { ...head, total, description, category: guessCategory(rows, ctx.expenseCategories), warnings };
  }
  if (lines.some((l) => !l.sure)) warnings.push("En algunas líneas la cantidad o el costo por unidad no se ven con claridad.");
  return {
    ...head,
    lines: lines.map((l) => ({ name: l.name, quantity: l.quantity, unit: l.unit, unit_cost: l.unitCost, matches: matchName(l.name, ctx.inventoryNames) })),
    warnings,
  };
}

/** Claude mira la imagen o el PDF y devuelve JSON con el esquema de la sección. */
async function readWithClaude(target: ScanTarget, file: ScanFile, ctx: Context): Promise<Record<string, unknown>> {
  const data = file.bytes.toString("base64");
  const documentBlock: Anthropic.Beta.BetaContentBlockParam =
    file.mime === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: "application/pdf", data } }
      : { type: "image", source: { type: "base64", media_type: file.mime, data } };

  try {
    if (file.mime === "application/pdf") {
      // Contar no cuesta y evita abrir aquí un PDF que podría venir preparado para agotar la memoria.
      const { input_tokens } = await getClient().beta.messages.countTokens({ model: MODEL, messages: [{ role: "user", content: [documentBlock] }] }, { timeout: 15_000 });
      if (input_tokens > PDF_MAX_TOKENS) throw new HttpError(413, "El PDF es muy largo. Sube solo las páginas de la factura (5 como máximo).");
    }
    const response = await getClient().beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMAS[target] } },
      messages: [{ role: "user", content: [documentBlock, { type: "text", text: instructions(target, ctx) }] }],
    });
    if (response.stop_reason !== "end_turn") {
      logServerError("ocr: respuesta incompleta", new Error(`stop_reason=${response.stop_reason}`));
      throw new HttpError(422, "No se pudo leer el documento. Intenta con una foto más clara.");
    }
    const text = [...response.content].reverse().find((b) => b.type === "text");
    const raw = JSON.parse(text && text.type === "text" ? text.text : "null") as Record<string, unknown> | null;
    if (!raw || typeof raw !== "object") throw new Error("respuesta vacía");
    return raw;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      logServerError("ocr: credenciales", error);
      throw new HttpError(503, "La lectura de documentos no está disponible: revisa ANTHROPIC_API_KEY.");
    }
    if (error instanceof Anthropic.RateLimitError) throw new HttpError(429, "Hay muchas lecturas en este momento. Intenta en un minuto.");
    if (error instanceof Anthropic.BadRequestError) {
      logServerError("ocr: solicitud rechazada", error);
      throw new HttpError(422, "No se pudo procesar ese archivo. Prueba con una foto JPG o un PDF más pequeño.");
    }
    logServerError("ocr", error);
    throw new HttpError(502, "No se pudo leer el documento en este momento. Intenta de nuevo.");
  }
}

/** Lee el documento y devuelve los datos listos para revisar en la sección indicada. */
export async function scanDocument(db: Queryable, businessId: string, target: ScanTarget, file: ScanFile): Promise<ScanResult> {
  const ctx = await loadContext(db, businessId, target);
  if (!isOcrConfigured()) throw new HttpError(503, "La lectura de documentos no está configurada en el servidor.");
  await reserveScan(db, businessId, isVisionConfigured() ? "google" : "claude");
  const raw = isVisionConfigured() ? await readWithGoogle(target, file, ctx) : await readWithClaude(target, file, ctx);

  const warnings = strings(raw.warnings).slice(0, 8);
  if (raw.is_readable === false) {
    throw new HttpError(422, warnings[0] ? `No se pudo leer: ${warnings[0]}` : "No se pudo leer el documento. Intenta con una foto más clara.");
  }

  if (target === "catalog") {
    const items: CatalogScanItem[] = arr(raw.items)
      .map((it) => ({
        name: str(it.name, 150) ?? "",
        category: str(it.category, 80),
        sku: str(it.sku, 60),
        price_cents: cents(it.price),
      }))
      .filter((it) => it.name)
      .slice(0, 200);
    if (items.length === 0) throw new HttpError(422, "No encontré productos en el documento.");
    return { target, supplier: str(raw.supplier, 120), items, warnings };
  }

  if (target === "expense") {
    const category = str(raw.category, 80);
    const supplier = str(raw.supplier, 120);
    const description = str(raw.description, 200) ?? (supplier ? `Compra - ${supplier}` : "Gasto");
    return {
      target,
      supplier,
      date: date(raw.date),
      invoice_number: str(raw.invoice_number, 40),
      description,
      total_cents: cents(raw.total, { positive: true }),
      category_id: category ? (ctx.expenseCategoryIds.get(norm(category)) ?? null) : null,
      warnings,
    };
  }

  const lines: InventoryScanLine[] = arr(raw.lines)
    .map((l) => {
      const match = str(l.matches, 120);
      const unit = typeof l.unit === "string" && (INVENTORY_UNITS as readonly string[]).includes(l.unit) ? (l.unit as InventoryUnit) : null;
      return {
        name: str(l.name, 120) ?? "",
        qty: hundredths(l.quantity),
        unit,
        unit_cost_cents: cents(l.unit_cost),
        match_id: (match && ctx.inventoryIds.get(norm(match))) || ctx.inventoryIds.get(norm(str(l.name, 120) ?? "")) || null,
      };
    })
    .filter((l) => l.name)
    .slice(0, 200);
  if (lines.length === 0) throw new HttpError(422, "No encontré productos en el documento.");
  return { target, supplier: str(raw.supplier, 120), date: date(raw.date), invoice_number: str(raw.invoice_number, 40), lines, warnings };
}

// ── Limpieza de valores ──

const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : []);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).map((s) => s.trim().slice(0, 200)) : []);

function str(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
}

function cents(v: unknown, { positive = false } = {}): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return null;
  const c = Math.round(v * 100);
  if (c > 2_000_000_000 || (positive && c === 0)) return null;
  return c;
}

function hundredths(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) return null;
  const h = Math.round(v * 100);
  return h > 0 && h <= MAX_QTY_HUNDREDTHS ? h : null;
}

function date(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : v;
}
