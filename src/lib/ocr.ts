import "server-only";
import { listCategories } from "./categories";
import type { Queryable } from "./db";
import { isVisionConfigured, readWithVision } from "./google-vision";
import { HttpError } from "./http";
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
 * Lee Google Cloud Vision (google-vision.ts, con GOOGLE_VISION_CREDENTIALS) y ocr-text.ts ordena el texto.
 * Sin esa credencial, la interfaz no muestra los botones de escanear.
 */

/** Si el servidor puede leer documentos. */
export function isOcrConfigured(): boolean {
  return isVisionConfigured();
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

/** Firma de los primeros bytes: que un .exe renombrado a .pdf no llegue a Google. */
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

/** Google lee el texto y ocr-text.ts lo convierte en los campos de cada sección. */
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

/** Lee el documento y devuelve los datos listos para revisar en la sección indicada. */
export async function scanDocument(db: Queryable, businessId: string, target: ScanTarget, file: ScanFile): Promise<ScanResult> {
  const ctx = await loadContext(db, businessId, target);
  if (!isOcrConfigured()) throw new HttpError(503, "La lectura de documentos no está configurada en el servidor.");
  await reserveScan(db, businessId);
  const raw = await readWithGoogle(target, file, ctx);

  const warnings = strings(raw.warnings).slice(0, 8);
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
