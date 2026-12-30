// De las palabras que devuelve Google Cloud Vision (con su posición) a los datos de un gasto, una compra o un menú.
// Funciones puras: sin red ni base de datos. Todo lo que sale de aquí lo revisa la persona antes de guardar.
import type { InventoryUnit } from "./scan-types";

// ── Respuesta de Vision (solo lo que se usa) ──

type Vertex = { x?: number; y?: number };
type Box = { vertices?: Vertex[]; normalizedVertices?: Vertex[] };
type VisionWord = { boundingBox?: Box; confidence?: number; symbols?: { text?: string; property?: { detectedBreak?: { type?: string } } }[] };
export type VisionPage = { width?: number; height?: number; blocks?: { paragraphs?: { words?: VisionWord[] }[] }[] };

/** Texto de una zona de la fila (separada de las demás por un espacio grande). */
export type Cell = { text: string; x0: number; x1: number };
/** Una fila del documento, de izquierda a derecha. `size` es el alto de la letra comparado con el normal del documento. */
export type Row = { text: string; cells: Cell[]; size: number };
export type OcrText = { rows: Row[]; confidence: number };

type Token = { text: string; cx: number; cy: number; w: number; h: number; angle: number };

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/** Arma las filas como se ven en el papel, aunque la foto esté inclinada o de lado. */
export function buildRows(pages: VisionPage[]): OcrText {
  const rows: Row[] = [];
  const confidences: number[] = [];
  for (const page of pages) {
    const tokens = pageTokens(page, confidences);
    if (tokens.length === 0) continue;
    // Inclinación del documento: la dirección típica de sus palabras largas (los vértices siguen el sentido de lectura).
    const long = tokens.filter((t) => t.text.length >= 3);
    const sample = long.length ? long : tokens;
    const rough = Math.atan2(median(sample.map((t) => Math.sin(t.angle))), median(sample.map((t) => Math.cos(t.angle))));
    const angle = rough + fineTilt(tokens, rough);
    const cos = Math.cos(-angle);
    const sin = Math.sin(-angle);
    const placed = tokens.map((t) => ({ ...t, x: t.cx * cos - t.cy * sin, y: t.cx * sin + t.cy * cos })).sort((a, b) => a.y - b.y);
    const normal = median(placed.map((t) => t.h)) || 1;

    const groups: { y: number; h: number; items: typeof placed }[] = [];
    for (const t of placed) {
      let best: (typeof groups)[number] | null = null;
      for (const g of groups.slice(-6)) {
        const d = Math.abs(g.y - t.y);
        if (d < 0.5 * Math.min(Math.max(g.h, t.h), 1.6 * Math.min(g.h, t.h)) && (!best || d < Math.abs(best.y - t.y))) best = g;
      }
      if (best) {
        best.items.push(t);
        best.y = best.items.reduce((s, i) => s + i.y, 0) / best.items.length;
        best.h = median(best.items.map((i) => i.h));
      } else groups.push({ y: t.y, h: t.h, items: [t] });
    }

    for (const g of groups.sort((a, b) => a.y - b.y)) {
      const cells: Cell[] = [];
      for (const t of g.items.sort((a, b) => a.x - b.x)) {
        const x0 = t.x - t.w / 2;
        const x1 = t.x + t.w / 2;
        const last = cells[cells.length - 1];
        if (last && x0 - last.x1 < 1.3 * g.h) {
          last.text += ` ${t.text}`;
          last.x1 = Math.max(last.x1, x1);
        } else cells.push({ text: t.text, x0, x1 });
      }
      rows.push({ text: cells.map((c) => c.text).join(" "), cells, size: g.h / normal });
    }
  }
  return { rows, confidence: confidences.length ? confidences.reduce((a, b) => a + b, 0) / confidences.length : 1 };
}

/** Ajuste fino de la inclinación (±3°): la que deja las palabras mejor alineadas en filas. */
function fineTilt(tokens: Token[], rough: number): number {
  const bin = Math.max(1, median(tokens.map((t) => t.h)) / 3);
  let best = { tilt: 0, score: -1 };
  for (let step = 0; step <= 24; step++) {
    // 0, +0.25°, −0.25°, +0.5°…: si empatan, gana la corrección más pequeña.
    const tilt = ((step % 2 ? 1 : -1) * Math.ceil(step / 2) * 0.25 * Math.PI) / 180;
    const cos = Math.cos(-rough - tilt);
    const sin = Math.sin(-rough - tilt);
    const bins = new Map<number, number>();
    for (const t of tokens) {
      const b = (t.cx * sin + t.cy * cos) / bin;
      const low = Math.floor(b);
      bins.set(low, (bins.get(low) ?? 0) + 1 - (b - low));
      bins.set(low + 1, (bins.get(low + 1) ?? 0) + (b - low));
    }
    let score = 0;
    for (const n of bins.values()) score += n * n;
    if (score > best.score * 1.001) best = { tilt, score };
  }
  return best.tilt;
}

/** Une los pedazos que Vision separa dentro de una misma palabra ("1", ",", "250", ".", "00" → "1,250.00"). */
function pageTokens(page: VisionPage, confidences: number[]): Token[] {
  const out: Token[] = [];
  const W = page.width || 1;
  const H = page.height || 1;
  const words = (page.blocks ?? []).flatMap((b) => (b.paragraphs ?? []).flatMap((p) => p.words ?? []));
  let text = "";
  let points: Vertex[][] = [];
  const flush = () => {
    if (text.trim() && points.length) {
      const [a, b, , d] = points[0];
      const last = points[points.length - 1];
      const angle = Math.atan2(b.y! - a.y!, b.x! - a.x!);
      const width = Math.hypot(last[1].x! - a.x!, last[1].y! - a.y!);
      const all = [a, d, last[1], last[2]];
      out.push({
        text: text.trim(),
        cx: all.reduce((s, p) => s + p.x!, 0) / 4,
        cy: all.reduce((s, p) => s + p.y!, 0) / 4,
        w: width,
        h: Math.max(...points.map((p) => Math.hypot(p[3].x! - p[0].x!, p[3].y! - p[0].y!))) || 1,
        angle,
      });
    }
    text = "";
    points = [];
  };
  for (const w of words) {
    const raw = w.boundingBox?.vertices?.length === 4 ? w.boundingBox.vertices.map((v) => ({ x: v.x ?? 0, y: v.y ?? 0 })) : null;
    const box = raw ?? (w.boundingBox?.normalizedVertices?.length === 4 ? w.boundingBox.normalizedVertices.map((v) => ({ x: (v.x ?? 0) * W, y: (v.y ?? 0) * H })) : null);
    const symbols = w.symbols ?? [];
    if (!box || symbols.length === 0) continue;
    if (typeof w.confidence === "number") confidences.push(w.confidence);
    text += symbols.map((s) => s.text ?? "").join("");
    points.push(box);
    const brk = symbols[symbols.length - 1].property?.detectedBreak?.type;
    if (brk && brk !== "UNKNOWN") flush();
  }
  flush();
  return out;
}

// ── Valores sueltos ──

export const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** "RD$ 1,250.50" → 1250.5 · "1.250,50" → 1250.5 · "1,250" → 1250. Null si no es un número limpio. */
export function parseAmount(raw: string): number | null {
  const s = raw.replace(/^(?:RD|US)?\$?\s*/i, "").replace(/\s*DOP$/, "").replace(/([.,]\d{2})[A-Z*]$/, "$1");
  if (/^\d{1,3}(,\d{3})+(\.\d{1,3})?$/.test(s)) return Number(s.replace(/,/g, ""));
  if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(s)) return Number(s.replace(/\./g, "").replace(",", "."));
  if (/^\d+,\d{1,2}$/.test(s)) return Number(s.replace(",", "."));
  if (/^\d*\.?\d+$/.test(s)) return Number(s);
  return null;
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

function isoDate(y: number, m: number, d: number, today: string): string | null {
  if (y < 100) y += 2000;
  if (m > 12 && d <= 12) [m, d] = [d, m];
  if (m < 1 || m > 12 || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return y >= 2000 && iso <= today ? iso : null;
}

function dateIn(text: string, today: string): string | null {
  const t = norm(text);
  let m = /\b(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})\b/.exec(t);
  if (m) return isoDate(+m[1], +m[2], +m[3], today);
  m = /\b(\d{1,2})\s?[/.-]\s?(\d{1,2})\s?[/.-]\s?(\d{4}|\d{2})\b/.exec(t);
  if (m) return isoDate(+m[3], +m[2], +m[1], today);
  m = /\b(\d{1,2})(?:\s+de)?[\s/.-]+(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*\.?(?:\s+del?)?[\s/.,-]+(\d{4}|\d{2})\b/.exec(t);
  if (m) return isoDate(+m[3], MONTHS.indexOf(m[2]) + 1, +m[1], today);
  return null;
}

/** Fecha de la factura (día/mes/año). Ignora vencimientos y fechas futuras. `today` en AAAA-MM-DD. */
export function findDate(rows: Row[], today: string): string | null {
  // Quita "Vence: 31/12/2027" aunque esté en la misma fila que la fecha de emisión.
  const texts = rows.map((r) => norm(r.text).replace(/(?:fecha\s+(?:de\s+)?)?(?:venc[a-z]*|vence|valid[ao]|hasta)\D*[\d/.-]+/g, " "));
  for (const list of [texts.filter((t) => /fecha|emision/.test(t)), texts]) {
    for (const t of list) {
      const d = dateIn(t, today);
      if (d) return d;
    }
  }
  return null;
}

/** NCF (B0100000001 o E310000000001) o, si no hay, el número de la factura o recibo. */
export function findInvoiceNumber(rows: Row[]): string | null {
  const usable = rows.filter((r) => !/modificad|afectad/.test(norm(r.text)));
  for (const r of usable) {
    // La letra O leída en lugar del cero es el error más común en un NCF.
    const m = /(?<![A-Z0-9])(E[\dO]{12}|B[\dO]{10})(?![A-Z\d])/.exec(r.text.toUpperCase().replace(/(?<=[BEO\d])\s(?=[\dO]{4})/g, ""));
    if (m) return m[1].replace(/O/g, "0");
  }
  for (const r of usable) {
    const m = /\b(?:factura|fact|recibo|ticket|conduce|orden|doc(?:umento)?)\b\.?\s*(?:n[o°º]\.?|num(?:ero)?\.?|#)?\s*[:#.-]?\s*([a-z]{0,4}-?\d[a-z0-9-]{1,18})\b/i.exec(norm(r.text));
    if (m) return m[1].toUpperCase();
  }
  return null;
}

const NOT_A_NAME =
  /\b(factura|recibo|ticket|comprobante|conduce|cotizacion|rnc|ncf|e-?ncf|cedula|tel|telefono|telefax|fax|whatsapp|fecha|hora|calle|c\/|av|ave|avenida|esq|esquina|carretera|autopista|km|local|plaza|sector|cliente|senor(?:es)?|caja|cajer[oa]|vendedor|bienvenid[oa]s?|gracias|original|copia|pagina|credito|consumidor|valid[ao]|direccion|sucursal|www|email|correo|republica dominicana|santo domingo)\b|@|\.com|\.do\b/;

/** Nombre del proveedor: lo primero con aspecto de nombre en la parte de arriba. */
export function findSupplier(rows: Row[]): string | null {
  for (const r of rows.slice(0, 10)) {
    for (const c of r.cells) {
      const text = c.text.replace(/^(?:raz[oó]n social|emisor|proveedor|nombre comercial)\s*(?:emisor)?\s*:?\s*/i, "").replace(/^[^\p{L}\d]+|[^\p{L}\d.)]+$/gu, "").trim();
      const letters = (text.match(/\p{L}/gu) ?? []).length;
      if (letters >= 3 && letters > text.replace(/\s/g, "").length * 0.6 && !NOT_A_NAME.test(norm(text))) return text.slice(0, 120);
    }
  }
  return null;
}

// ── Total de la factura ──

/** "RD$ 75" (o "RD$S 75", mal leído) → "RD$75": el símbolo y el monto son una sola palabra. */
const MONEY_GAP = /(RD|US)?\$S?\s+(?=\d)/gi;
/** "1,708 23" y "90 00": se perdió el punto de los centavos. */
const fixCents = (text: string) => text.replace(/(?<![\d.,])(\d{1,3}(?:,\d{3})+) (\d{2})$/, "$1.$2").replace(/(?<![\d.,])(\d{2,3}) (00)$/, "$1.$2");

const amountsIn = (text: string): number[] =>
  fixCents(text)
    .replace(MONEY_GAP, "$1$")
    .split(" ")
    .filter((t) => /\d/.test(t) && !t.endsWith("%"))
    .map(parseAmount)
    .filter((n): n is number => n !== null && n > 0);

const NOT_TOTAL = /sub\s?-?total|total(?:es)?\s*(?:de\s*)?(?:itbis|impuestos?|descuentos?|desc|exento|gravado|articulos?|items?|productos?|unidades|cantidad|lineas|ahorro|ahorrado|puntos)|itbis\s*total/;
const PAID = /efectivo|recibido|cambio|devuelta|devolver|tarjeta|pagado|entregado|ahorro|puntos|balance|rnc|tel|ncf/;

export function findTotal(rows: Row[]): { total: number | null; sure: boolean } {
  let best: { value: number; rank: number } | null = null;
  for (const [i, r] of rows.entries()) {
    const t = norm(r.text);
    if (!/\bt[o0]ta[l1]\b|neto a pagar|monto a pagar|a pagar/.test(t) || NOT_TOTAL.test(t)) continue;
    // El encabezado de la tabla ("Cant. Descripción Precio Total") no es el total.
    if (isHeader(r)) continue;
    let nums = amountsIn(r.text);
    // El monto puede haber quedado en la fila siguiente, solo.
    if (nums.length === 0 && rows[i + 1] && !/\p{L}{3}/u.test(rows[i + 1].text)) nums = amountsIn(rows[i + 1].text);
    if (nums.length === 0) continue;
    const value = nums[nums.length - 1];
    const rank = /a pagar|total general|gran total|monto total|valor total|neto/.test(t) ? 2 : 1;
    if (!best || rank > best.rank || (rank === best.rank && value >= best.value)) best = { value, rank };
  }
  if (best) return { total: best.value, sure: true };
  const others = rows.filter((r) => !PAID.test(norm(r.text))).flatMap((r) => r.text.split(" ").filter((w) => /[.,]\d{2}$/.test(w)).map(parseAmount));
  const max = Math.max(0, ...others.filter((n): n is number => n !== null));
  return { total: max || null, sure: false };
}

// ── Líneas de una factura de compra ──

export type InvoiceLine = { name: string; sku: string | null; quantity: number | null; unit: InventoryUnit | null; unitCost: number | null; sure: boolean };

const UNIT_WORDS: Record<string, InventoryUnit> = {};
for (const [unit, words] of Object.entries({
  lb: "lb lbs libra libras",
  kg: "kg kgs kilo kilos",
  l: "l lt lts litro litros",
  oz: "oz onz onza onzas",
  g: "g gr grs gramo gramos",
  unit: "u ud uds und unds unid unids unidad unidades pza pzas pieza piezas caja cajas cj paq paqs paquete paquetes pqte funda fundas fda saco sacos fardo fardos botella botellas lata latas galon galones gl gal doc docena",
}))
  for (const w of words.split(" ")) UNIT_WORDS[w] = unit as InventoryUnit;
const unitOf = (w: string): InventoryUnit | null => UNIT_WORDS[norm(w).replace(/\.$/, "")] ?? null;

type Column = "qty" | "price" | "total" | "tax" | "name" | "code" | "unit";
const COLUMN_WORDS: [Column, RegExp][] = [
  ["code", /^(cod|codigo|ref|referencia|sku|item)\.?$/],
  ["qty", /^(cant|cantidad|qty|cantid)\.?$/],
  ["name", /^(descripcion|desc|articulos?|productos?|detalle|concepto)\.?$/],
  ["unit", /^(unidad|und|u\/m|um|medida)\.?$/],
  ["price", /^(precio|costo|p\.?u|p\.?unit|unitario|unit)\.?$/],
  ["tax", /^(itbis|impuestos?|descuento|dcto|%)\.?$/],
  ["total", /^(total|importe|valor|monto|subtotal|sub-total)\.?$/],
];

function headerColumns(r: Row): { col: Column; x: number }[] {
  const found: { col: Column; x: number }[] = [];
  for (const c of r.cells) {
    const words = c.text.split(" ");
    let at = 0;
    for (const w of words) {
      const col = COLUMN_WORDS.find(([, re]) => re.test(norm(w).replace(/[:|]/g, "")))?.[0];
      const x = c.x0 + ((at + w.length / 2) / Math.max(1, c.text.length)) * (c.x1 - c.x0);
      at += w.length + 1;
      // "Precio unitario" y "Precio unidad" son una sola columna.
      if (col && !(found.length && ((col === "price" || col === "unit") && found[found.length - 1].col === "price"))) found.push({ col, x });
    }
  }
  return found;
}

function isHeader(r: Row): boolean {
  if (amountsIn(r.text).length > 0) return false;
  const cols = new Set(headerColumns(r).map((c) => c.col));
  return cols.size >= 2 && (cols.has("name") || cols.has("qty") || cols.has("price"));
}

const SKIP_LINE = /sub\s?-?total|\bitbis\b|impuesto|descuento|propina|\bley\b|efectivo|cambio|devuelta|tarjeta|\brnc\b|\bncf\b|\btel\b|telefono|\bfecha\b|\bhora\b|cajer[oa]|vendedor|cliente|direccion|gracias|autoriza|aprobacion|\bfactura\b|recibido|\bbalance\b|whatsapp|codigo de seguridad|firma digital|\b(?:recibo|ticket|conduce|cotizacion|comprobante)\b/;
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.05, Math.abs(b) * 0.006);

type Num = { value: number; x: number; raw: string; index: number };

/** Productos de una factura o ticket, con cantidad y costo por unidad. */
export function parseInvoiceLines(rows: Row[]): InvoiceLine[] {
  const headerAt = rows.findIndex(isHeader);
  const columns = headerAt >= 0 ? headerColumns(rows[headerAt]) : [];
  const hasQtyColumn = columns.some((c) => c.col === "qty");
  const lines: (InvoiceLine & { total: number | null })[] = [];
  let pending: { q: number; u: number; unit: InventoryUnit | null } | null = null;

  for (const r of rows.slice(headerAt + 1)) {
    const t = norm(r.text);
    if (isHeader(r)) continue;
    if (/\bt[o0]ta[l1]\b|a pagar/.test(t)) {
      if (lines.length > 0 && !/\bitems?\b|articulos/.test(t)) break;
      continue;
    }
    if (SKIP_LINE.test(t) || dateLike(t) || /\d{3}[- .)]+\d{3}[- .]\d{4}/.test(t)) {
      if (lines.length > 0 && /sub\s?-?total/.test(t)) break;
      continue;
    }

    // Fila que solo dice "2 x 150.00": su producto está en la fila de arriba o en la de abajo.
    const times = /^(\d+(?:[.,]\d+)?)\s*([a-z.]*)\s*[x@*]\s*(?:rd)?\$?\s*(\d[\d.,]*)(?:\s*\/?\s*[a-z]{1,4}\.?)?((?:\s+(?:rd)?\$?[\d.,]+[a-z]?)*)$/.exec(t);
    if (times) {
      const q = parseAmount(times[1]);
      const u = parseAmount(times[3]);
      if (q && u) {
        const prev = lines[lines.length - 1];
        const extra = amountsIn(times[4]);
        const unit = times[2] ? unitOf(times[2]) : null;
        const fits = prev && !prev.sure && (prev.total === null || close(prev.total, q * u) || extra.some((n) => close(n, q * u)));
        if (fits) Object.assign(prev, { quantity: q, unitCost: u, unit: unit ?? prev.unit, sure: true });
        else pending = { q, u, unit };
        continue;
      }
    }

    const words = r.cells.flatMap((c, cell) => {
      const parts = fixCents(c.text).replace(MONEY_GAP, "$1$").split(" ");
      let at = 0;
      const len = Math.max(1, parts.join(" ").length);
      return parts.map((w) => {
        const x = c.x0 + ((at + w.length / 2) / len) * (c.x1 - c.x0);
        at += w.length + 1;
        return { w, x, cell };
      });
    });
    const isWord = (w: string) => /\p{L}{2,}/u.test(w) && parseAmount(w) === null && !unitOf(w);
    // "FUNDAS PLASTICAS": una unidad sin número delante es parte del nombre.
    const first = words.findIndex(({ w }, i) => isWord(w) || (/\p{L}{3}/u.test(w) && !words.slice(0, i).some((p) => /\d/.test(p.w))));
    if (first < 0) continue;
    const lastWord = words.findLastIndex(({ w }) => isWord(w));

    const nums: Num[] = [];
    const inName: string[] = [];
    let sku: string | null = null;
    let unit: InventoryUnit | null = null;
    let leadQty: number | null = null;
    for (const [i, { w, x, cell }] of words.entries()) {
      const value = parseAmount(w);
      const next = words[i + 1]?.w;
      const glued = /^(\d+(?:[.,]\d+)?)(\p{L}+)\.?$/u.exec(w);
      if (i < first) {
        if (glued && unitOf(glued[2])) {
          leadQty = parseAmount(glued[1]);
          unit = unitOf(glued[2]);
        } else if (value !== null && /^\d{5,}$/.test(w)) sku = w;
        else if (value !== null) nums.push({ value, x, raw: w, index: i });
        else if (unitOf(w)) unit = unitOf(w);
        else if (/^[A-Z]*\d[A-Z\d-]{2,}$/i.test(w)) sku ??= w;
      } else if (i <= lastWord) inName.push(w);
      else if (value !== null && next && unitOf(next) && !/[.,]\d{2}$/.test(w) && nums.length === 0 && leadQty === null && (!hasQtyColumn || cell === words[lastWord].cell)) {
        inName.push(w); // "HARINA 25 LB": es la presentación, no la cantidad comprada
      } else if (value !== null) nums.push({ value, x, raw: w, index: i });
      else if (glued && unitOf(glued[2]) && nums.length === 0) inName.push(w);
      else if (unitOf(w)) {
        if (nums.length === 0) inName.push(w);
        else unit ??= unitOf(w);
      }
    }
    const name = inName.join(" ").replace(/^[^\p{L}\d]+|[\s.:*|_-]+$/gu, "").trim();
    if (!name || !/\p{L}{2}/u.test(name)) continue;
    if (leadQty !== null) nums.unshift({ value: leadQty, x: words[0].x, raw: String(leadQty), index: -1 });

    const line = { name: name.slice(0, 120), sku, unit, ...prices(nums, columns, first) };
    if (pending) {
      // "2 x 150.00" venía en la fila de arriba.
      Object.assign(line, { quantity: pending.q, unitCost: pending.u, unit: pending.unit ?? unit, sure: line.total === null || nums.some((n) => close(n.value, pending!.q * pending!.u)) });
      pending = null;
    }
    lines.push(line);
  }
  // Sin precio ni cantidad casi siempre es texto suelto (lema, dirección), no un producto.
  return lines.filter((l) => l.quantity !== null || l.unitCost !== null).map(({ total: _total, ...l }) => l);
}

function dateLike(t: string): boolean {
  return /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/.test(t) || dateIn(t, "9999-12-31") !== null;
}

/** Decide cuál número es la cantidad, cuál el costo por unidad y cuál el total de la línea. */
function prices(nums: Num[], columns: { col: Column; x: number }[], nameAt: number): { quantity: number | null; unitCost: number | null; total: number | null; sure: boolean } {
  if (nums.length === 0) return { quantity: null, unitCost: null, total: null, sure: false };
  const byColumn = new Map<Column, Num>();
  if (columns.length >= 2) {
    for (const n of nums) {
      const col = columns.filter((c) => c.col !== "name" && c.col !== "code" && c.col !== "unit").reduce<{ col: Column; x: number } | null>((b, c) => (!b || Math.abs(c.x - n.x) < Math.abs(b.x - n.x) ? c : b), null);
      if (col && !byColumn.has(col.col)) byColumn.set(col.col, n);
    }
  }
  // La cuenta manda: cantidad × costo = total, con o sin ITBIS.
  type Fit = { q: Num; u: Num; t: Num; score: number };
  let best: Fit | null = null;
  for (const q of nums)
    for (const u of nums)
      for (const t of nums) {
        if (q === u || t === q || t === u || t.index < u.index) continue;
        const p = q.value * u.value;
        const exact = close(t.value, p);
        const taxed = close(t.value, p * 1.18) || close(t.value, p * 1.16) || nums.some((n) => n !== q && n !== u && n !== t && close(t.value, p + n.value));
        if (!p || (!exact && !taxed)) continue;
        const score = (exact ? 4 : 2) + (byColumn.get("qty") === q ? 3 : 0) + (byColumn.get("price") === u ? 3 : 0) + (byColumn.get("total") === t ? 1 : 0) + (q.index < u.index ? 1 : 0) + (/[.,]\d{2}$/.test(u.raw) && !/[.,]\d{2}$/.test(q.raw) ? 2 : 0);
        if (!best || score > best.score) best = { q, u, t, score };
      }
  if (best) return { quantity: best.q.value, unitCost: best.u.value, total: best.t.value, sure: true };

  const qty = byColumn.get("qty")?.value ?? null;
  const price = byColumn.get("price")?.value ?? null;
  const total = byColumn.get("total")?.value ?? null;
  if (!qty && price && total !== null) {
    // No se leyó la cantidad: sale de la cuenta si da un número entero.
    for (const net of [total, total - (byColumn.get("tax")?.value ?? 0), total / 1.18]) {
      const q = Math.round(net / price);
      if (q >= 1 && close(net, q * price)) return { quantity: q, unitCost: price, total, sure: q === 1 };
    }
  }
  if (qty && price !== null) return { quantity: qty, unitCost: price, total, sure: total === null };
  if (qty && total !== null) return { quantity: qty, unitCost: total / qty, total, sure: false };
  if (columns.length >= 2 && price !== null) return { quantity: 1, unitCost: price, total, sure: false };

  const last = nums[nums.length - 1];
  const lead = nums.find((n) => n.index < nameAt && Number.isInteger(n.value) && n.value > 0 && n.value < 1000);
  if (lead && lead !== last) return { quantity: lead.value, unitCost: last.value / lead.value, total: last.value, sure: lead.value === 1 };
  if (lead) return { quantity: lead.value, unitCost: null, total: null, sure: true };
  // Un solo monto (o ITBIS y valor): una unidad.
  return { quantity: 1, unitCost: last.value, total: last.value, sure: false };
}

export function looksLikeInvoice(rows: Row[]): boolean {
  const all = rows.map((r) => norm(r.text));
  return rows.some((r) => isHeader(r) && headerColumns(r).some((c) => c.col === "qty")) || all.some((t) => /\bncf\b|sub\s?-?total|total a pagar|\bfactura\b/.test(t));
}

// ── Menús y listas de precios ──

export type MenuItem = { name: string; category: string | null; price: number | null };

const NOT_MENU = /^(?:nuestr[oa] )?(?:menu|carta|lista de precios)\b|\d{3}[- .)]+\d{3}[- .]\d{4}|@|www\.|\.com\b|\brnc\b|\btel\b|telefono|whatsapp|instagram|facebook|horario|abierto|\bdelivery\b.*\d|\bitbis\b|impuesto|\bley\b|lunes|domingo|\b\d{1,2}:\d{2}\b|\ba\.?m\.?\b|\bp\.?m\.?\b/;

/** Nombre y precio de cada producto; admite menús de varias columnas y precios en la línea de abajo. */
export function parseMenu(rows: Row[], knownCategories: string[] = []): MenuItem[] {
  const known = new Map(knownCategories.map((c) => [norm(c), c]));
  const items: MenuItem[] = [];
  const headings: { x: number; name: string }[] = [];
  let loose: Cell[] = [];

  /** Categoría vigente en esa parte de la hoja: el último título de su columna. */
  const categoryAt = (x: number, width: number) => {
    const near = headings.filter((h) => Math.abs(h.x - x) < width * 0.35);
    return (near[near.length - 1] ?? headings[headings.length - 1])?.name ?? null;
  };
  const right = Math.max(1, ...rows.flatMap((r) => r.cells.map((c) => c.x1)));
  const left = Math.min(right - 1, ...rows.flatMap((r) => r.cells.map((c) => c.x0)));
  const width = right - left;

  for (const r of rows) {
    if (NOT_MENU.test(norm(r.text)) || isHeader(r)) {
      loose = [];
      continue;
    }
    const nextLoose: Cell[] = [];
    let name: Cell | null = null;
    for (const c of r.cells) {
      const { label, price } = splitPrice(c.text);
      if (price === null) {
        if (name) nextLoose.push(name);
        name = label ? { ...c, text: label } : name;
        continue;
      }
      if (label) {
        if (name) nextLoose.push(name);
        items.push({ name: label, price, category: categoryAt(c.x0, width) });
        name = null;
      } else if (name) {
        items.push({ name: name.text, price, category: categoryAt(name.x0, width) });
        name = null;
      } else {
        // Precio solo: es del texto que quedó justo encima.
        const mid = (c.x0 + c.x1) / 2;
        const above = loose.filter((l) => mid > l.x0 - width * 0.05 && mid < l.x1 + width * 0.05).pop();
        if (above) {
          items.push({ name: above.text, price, category: categoryAt(above.x0, width) });
          loose = loose.filter((l) => l !== above);
          const h = headings.findIndex((x) => x.name === title(above.text));
          if (h >= 0) headings.splice(h, 1);
          items[items.length - 1].category = categoryAt(above.x0, width);
        }
      }
    }
    if (name) nextLoose.push(name);
    for (const c of nextLoose) {
      const text = c.text.replace(/[:\s]+$/, "");
      const words = text.split(" ").length;
      const upper = text === text.toUpperCase() && /\p{L}{3}/u.test(text);
      const match = known.get(norm(text));
      if (match || (words <= 4 && /\p{L}{3}/u.test(text) && (r.size >= 1.2 || upper || c.text.trim().endsWith(":")) && !/^precios?$/.test(norm(text)))) headings.push({ x: c.x0, name: match ?? title(text) });
    }
    loose = nextLoose;
  }
  return items.filter((i) => /\p{L}{2}/u.test(i.name));
}

const title = (s: string) => {
  const t = s.replace(/[:\s]+$/, "");
  return (t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t).slice(0, 80);
};

/** "Empanada de pollo ..... RD$75" → nombre y precio. "Refresco 20 oz" no lleva precio. */
function splitPrice(text: string): { label: string; price: number | null } {
  const clean = text.replace(/[.·•_\-–—]{2,}/g, " ").replace(MONEY_GAP, "$1$").replace(/\s+/g, " ").trim();
  const words = clean.split(" ");
  let last = words.pop() ?? "";
  if (/^(pesos|dop|c\/u)\.?$/i.test(last) && words.length) last = words.pop()!;
  const price = /\d/.test(last) ? parseAmount(last) : null;
  const tidy = (s: string) => s.replace(/^[^\p{L}\d(]+|[^\p{L}\d)%"]+$/gu, "").trim();
  if (price === null || price <= 0) return { label: tidy(clean), price: null };
  // Varios precios (chico, mediano, grande): se toma el primero.
  let value = price;
  while (words.length > 1 && /^(?:RD)?\$?\d{2,}(?:[.,]\d+)*$/i.test(words[words.length - 1])) value = parseAmount(words.pop()!) ?? value;
  return { label: tidy(words.join(" ")), price: value };
}

// ── Relacionar con lo que el negocio ya tiene ──

const stem = (w: string) => w.replace(/(?:es|s)$/, "");
const tokens = (s: string) =>
  norm(s)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !unitOf(w))
    .map(stem);

/** El insumo cuyo nombre aparece completo en la línea ("Harina" en "HARINA BLANQUITA 25 LB"); null si hay duda. */
export function matchName(line: string, names: string[]): string | null {
  const exact = names.find((n) => norm(n) === norm(line));
  if (exact) return exact;
  const have = new Set(tokens(line));
  let best: { name: string; score: number } | null = null;
  let tie = false;
  for (const name of names) {
    const want = tokens(name);
    if (want.length === 0 || !want.every((w) => have.has(w))) continue;
    if (!best || want.length > best.score) {
      best = { name, score: want.length };
      tie = false;
    } else if (want.length === best.score) tie = true;
  }
  return best && !tie ? best.name : null;
}

/** Palabras que apuntan al mismo tipo de gasto: si la factura trae una y la categoría otra, van juntas. */
const EXPENSE_HINTS = [
  "luz electricidad energia electrica edesur edenorte edeeste",
  "agua caasd coraasan inapa",
  "internet telefono telefonia comunicacion claro altice viva wind",
  "combustible gasolina gasoil diesel glp propano gas estacion",
  "alquiler renta arrendamiento",
  "transporte envio envios delivery flete mensajeria pasaje",
  "insumo ingrediente ingredientes alimento alimentos materia mercancia compra harina aceite queso pollo azucar huevo carne supermercado hipermercado colmado almacen",
  "empaque empaques desechable desechables envase envases servilleta vaso funda",
  "limpieza detergente cloro desinfectante",
  "nomina sueldo sueldos salario personal",
  "mantenimiento reparacion repuesto ferreteria",
  "publicidad marketing impresion imprenta volante",
  "impuesto impuestos dgii tss",
  "oficina papeleria papel tinta",
].map((g) => new Set(g.split(" ").map(stem)));

/** Categoría de gasto que mejor encaja con el texto de la factura; null si ninguna o si hay empate. */
export function guessCategory(rows: Row[], categories: string[]): string | null {
  const words = new Set(tokens(rows.filter((r) => !/itbis|impuesto/.test(norm(r.text))).map((r) => r.text).join(" ")));
  let best: { name: string; score: number } | null = null;
  let tie = false;
  for (const name of categories) {
    const own = tokens(name);
    let score = own.filter((w) => words.has(w)).length * 2;
    for (const group of EXPENSE_HINTS) if (own.some((w) => group.has(w))) for (const w of group) if (words.has(w)) score++;
    if (score === 0) continue;
    if (!best || score > best.score) {
      best = { name, score };
      tie = false;
    } else if (score === best.score) tie = true;
  }
  return best && !tie ? best.name : null;
}
