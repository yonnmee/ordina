// Contenido imprimible (ticket de 80 mm y PDF) de comprobantes, reporte Z e IT-1. Funciones puras: un mismo contenido
// sale en HTML para la impresora térmica y en PDF.
import { PDFDocument, type PDFFont, StandardFonts } from "pdf-lib";
import QRCode from "qrcode";
import { ECF_TYPES } from "../dgii.ts";
import { formatRD } from "../money.ts";
import { formatTaxId } from "./tax-id.ts";
import { ecfDate, qrUrl } from "./ecfXmlBuilder.ts";
import { type DgiiEnvironment, PAYMENT_KEYS, PAYMENT_LABELS, type Payments, RECEIPT_KINDS, type ReceiptKind } from "./types.ts";

export type Block =
  | { type: "title" | "center" | "text" | "strong" | "small"; text: string }
  | { type: "row"; left: string; right: string; strong?: boolean }
  | { type: "line" }
  /** QR de 22 mm o más, abajo a la izquierda, con su texto al lado o debajo. */
  | { type: "qr"; url: string; captions: string[] };

export type TicketReceipt = {
  kind: ReceiptKind;
  series: "B" | "E";
  ncf: string;
  dgii_environment: string;
  sequence_expires_on: string | null;
  issued_on: string;
  party_tax_id: string | null;
  party_name: string | null;
  modified_ncf: string | null;
  modification_reason: string | null;
  itbis_refundable: boolean;
  payment_term: number;
  due_on: string | null;
  discount_cents: number;
  taxed18_cents: number;
  taxed16_cents: number;
  taxed0_cents: number;
  exempt_cents: number;
  itbis18_cents: number;
  itbis16_cents: number;
  total_cents: number;
  itbis_withheld_cents: number;
  isr_withheld_cents: number;
  payments: Payments;
  status: "ISSUED" | "VOIDED";
  is_contingency: boolean;
  dgii_sent_as: "ECF" | "RFCE" | null;
  security_code: string | null;
  signed_at: string | null;
};
export type TicketLine = { item_name: string; quantity: number; unit_price_cents: number; discount_cents: number; amount_cents: number; billing_indicator: number };
export type TicketIssuer = { rnc: string; legal_name: string; trade_name: string | null; fiscal_address: string; phone: string | null };

const shortDate = (iso: string) => ecfDate(iso).replace(/-/g, "/");
const money = (cents: number) => formatRD(cents, "RD$");

export function receiptBlocks(issuer: TicketIssuer, r: TicketReceipt, lines: TicketLine[]): Block[] {
  const out: Block[] = [];
  const add = (...blocks: (Block | false | null | "" | 0)[]) => out.push(...blocks.filter((b): b is Block => !!b));
  const electronic = r.series === "E";
  const isPurchase = r.kind === "COMPRAS" || r.kind === "GASTOS_MENORES";
  add(
    { type: "title", text: issuer.trade_name || issuer.legal_name },
    issuer.trade_name && issuer.trade_name !== issuer.legal_name && { type: "center", text: issuer.legal_name },
    { type: "center", text: `RNC: ${formatTaxId(issuer.rnc)}` },
    { type: "center", text: issuer.fiscal_address },
    issuer.phone && { type: "center", text: `Tel.: ${issuer.phone}` },
    { type: "line" },
    { type: "strong", text: electronic ? ECF_TYPES[RECEIPT_KINDS[r.kind].E] : RECEIPT_KINDS[r.kind].label },
    { type: "row", left: electronic ? "e-NCF:" : "NCF:", right: r.ncf, strong: true },
    { type: "row", left: "Fecha de emisión:", right: shortDate(r.issued_on) },
    r.sequence_expires_on && r.kind !== "CONSUMO" && r.kind !== "NOTA_CREDITO" && { type: "row", left: "Válido hasta:", right: shortDate(r.sequence_expires_on) },
    r.modified_ncf && { type: "row", left: "NCF modificado:", right: r.modified_ncf },
    r.modification_reason && { type: "text", text: `Motivo: ${r.modification_reason}` },
    r.party_name && { type: "text", text: `${isPurchase ? "Proveedor" : "Cliente"}: ${r.party_name}` },
    r.party_tax_id && { type: "text", text: `${r.party_tax_id.length === 9 ? "RNC" : "Cédula"}: ${formatTaxId(r.party_tax_id)}` },
    { type: "line" },
  );
  for (const l of lines) {
    add(
      { type: "row", left: `${l.item_name}${l.billing_indicator === 4 ? " (E)" : ""}`, right: money(l.amount_cents) },
      (l.quantity !== 1 || l.discount_cents > 0) && {
        type: "small",
        text: `${l.quantity} × ${money(l.unit_price_cents)}${l.discount_cents > 0 ? ` − descuento ${money(l.discount_cents)}` : ""}`,
      },
    );
  }
  add(
    { type: "line" },
    r.taxed18_cents > 0 && { type: "row", left: "Gravado 18 %", right: money(r.taxed18_cents) },
    r.taxed16_cents > 0 && { type: "row", left: "Gravado 16 %", right: money(r.taxed16_cents) },
    r.taxed0_cents > 0 && { type: "row", left: "Gravado 0 %", right: money(r.taxed0_cents) },
    r.exempt_cents > 0 && { type: "row", left: "Exento (E)", right: money(r.exempt_cents) },
    r.discount_cents > 0 && { type: "row", left: "Descuento incluido", right: money(r.discount_cents) },
    r.itbis18_cents > 0 && { type: "row", left: "ITBIS 18 %", right: money(r.itbis18_cents) },
    r.itbis16_cents > 0 && { type: "row", left: "ITBIS 16 %", right: money(r.itbis16_cents) },
    { type: "row", left: "TOTAL", right: money(r.total_cents), strong: true },
    r.itbis_withheld_cents > 0 && { type: "row", left: "ITBIS retenido", right: money(r.itbis_withheld_cents) },
    r.isr_withheld_cents > 0 && { type: "row", left: "ISR retenido", right: money(r.isr_withheld_cents) },
    { type: "line" },
  );
  for (const k of PAYMENT_KEYS) add(r.payments[k] > 0 && { type: "row", left: PAYMENT_LABELS[k], right: money(r.payments[k]) });
  add(
    r.payment_term === 2 && r.due_on && { type: "row", left: "Pagar antes del", right: shortDate(r.due_on) },
    !r.itbis_refundable && { type: "small", text: "Nota con más de 30 días de la factura: no devuelve el ITBIS." },
  );
  if (r.is_contingency) add({ type: "strong", text: "COMPROBANTE EMITIDO EN CONTINGENCIA" });
  if (r.status === "VOIDED") add({ type: "strong", text: "*** ANULADO ***" });
  if (electronic && r.security_code && r.signed_at) {
    const url = qrUrl(r.dgii_environment as DgiiEnvironment, {
      rnc: issuer.rnc,
      encf: r.ncf,
      total_cents: r.total_cents,
      security_code: r.security_code,
      buyer_tax_id: r.party_tax_id,
      issued_on: r.issued_on,
      signed_at: r.signed_at,
      is_summary: r.dgii_sent_as === "RFCE",
    });
    add(
      { type: "line" },
      { type: "qr", url, captions: [`Código de seguridad: ${r.security_code}`, `Fecha de firma: ${r.signed_at.replace(/-/g, "/")}`] },
    );
    if (r.dgii_environment !== "Prod") add({ type: "strong", text: "PRUEBA, SIN VALIDEZ FISCAL" });
  }
  return out;
}

type ZContent = {
  business: { rnc: string; legal_name: string; trade_name: string | null; address: string };
  test_environment: boolean;
  business_date: string;
  shifts: { opened_by: string; closed_by: string | null }[];
  kinds: { type: string; label: string; issued: number; voided: number; first_ncf: string; last_ncf: string; net_cents: number; itbis_cents: number; total_cents: number }[];
  sales: { count: number; taxed18_cents: number; taxed16_cents: number; exempt_cents: number; itbis18_cents: number; itbis16_cents: number; total_cents: number };
  payments: Payments;
  voids: { ncf: string; total_cents: number; code: string; reason: string }[];
  contingency_count: number;
  pending_dgii_count: number;
  without_receipt: { count: number; total_cents: number };
  cash: { opening_cents: number; sales_cents: number; deposits_cents?: number; expenses_cents: number; expected_cents: number; counted_cents: number | null; difference_cents: number | null };
};

export function zBlocks(z: ZContent, stored: { z_number: number; hash: string } | null): Block[] {
  const out: Block[] = [
    { type: "title", text: z.business.trade_name || z.business.legal_name },
    { type: "center", text: `RNC: ${formatTaxId(z.business.rnc)}` },
    { type: "center", text: z.business.address },
    { type: "line" },
    { type: "strong", text: stored ? `REPORTE Z N.º ${String(stored.z_number).padStart(6, "0")}` : "CIERRE DIARIO (resumen, sin número de Z)" },
    { type: "row", left: "Fecha:", right: shortDate(z.business_date) },
    ...z.shifts.map((s): Block => ({ type: "text", text: `Turno de ${s.opened_by}${s.closed_by ? `, cerrado por ${s.closed_by}` : ", sin cerrar"}` })),
    { type: "line" },
  ];
  if (z.kinds.length === 0) out.push({ type: "text", text: "Sin comprobantes fiscales." });
  for (const k of z.kinds) {
    out.push(
      { type: "strong", text: `${k.type} · ${k.label}` },
      { type: "small", text: `${k.first_ncf} a ${k.last_ncf}` },
      { type: "row", left: `${k.issued} emitido(s), ${k.voided} anulado(s)`, right: money(k.total_cents) },
      { type: "small", text: `Sin ITBIS ${money(k.net_cents)} · ITBIS ${money(k.itbis_cents)}` },
    );
  }
  out.push(
    { type: "line" },
    { type: "strong", text: "VENTAS CON COMPROBANTE" },
    { type: "row", left: "Gravado 18 %", right: money(z.sales.taxed18_cents) },
    { type: "row", left: "Gravado 16 %", right: money(z.sales.taxed16_cents) },
    { type: "row", left: "Exento", right: money(z.sales.exempt_cents) },
    { type: "row", left: "ITBIS 18 %", right: money(z.sales.itbis18_cents) },
    { type: "row", left: "ITBIS 16 %", right: money(z.sales.itbis16_cents) },
    { type: "row", left: "TOTAL", right: money(z.sales.total_cents), strong: true },
  );
  for (const k of PAYMENT_KEYS) if (z.payments[k] !== 0) out.push({ type: "row", left: PAYMENT_LABELS[k], right: money(z.payments[k]) });
  if (z.without_receipt.count > 0) out.push({ type: "row", left: `Ventas sin comprobante (${z.without_receipt.count})`, right: money(z.without_receipt.total_cents) });
  if (z.voids.length > 0) {
    out.push({ type: "line" }, { type: "strong", text: "ANULADOS" });
    for (const v of z.voids) out.push({ type: "row", left: v.ncf, right: money(v.total_cents) }, { type: "small", text: [v.code, v.reason].filter(Boolean).join(" · ") });
  }
  out.push(
    { type: "line" },
    { type: "strong", text: "ARQUEO DE CAJA" },
    { type: "row", left: "Fondo inicial", right: money(z.cash.opening_cents) },
    { type: "row", left: "Ventas en efectivo", right: money(z.cash.sales_cents) },
    ...(z.cash.deposits_cents ? [{ type: "row", left: "Abonos en efectivo", right: money(z.cash.deposits_cents) } as Block] : []),
    { type: "row", left: "Gastos en efectivo", right: money(-z.cash.expenses_cents) },
    { type: "row", left: "Efectivo esperado", right: money(z.cash.expected_cents), strong: true },
  );
  if (z.cash.counted_cents !== null) {
    out.push({ type: "row", left: "Efectivo contado", right: money(z.cash.counted_cents) }, { type: "row", left: "Diferencia", right: money(z.cash.difference_cents!), strong: true });
  }
  if (z.contingency_count > 0) out.push({ type: "text", text: `${z.contingency_count} comprobante(s) emitido(s) en contingencia.` });
  if (z.pending_dgii_count > 0) out.push({ type: "text", text: `${z.pending_dgii_count} e-CF sin respuesta final de la DGII al generar este reporte.` });
  if (z.test_environment) out.push({ type: "strong", text: "PRUEBA, SIN VALIDEZ FISCAL" });
  if (stored) out.push({ type: "line" }, { type: "small", text: `Huella: ${stored.hash}` });
  return out;
}

// ---------- QR ----------

/** Versión 8, como pide la DGII. Si la dirección no cabe (con RNC de comprador suele pasar), la menor versión que alcance. */
function qrMatrix(url: string) {
  for (const options of [{ version: 8, errorCorrectionLevel: "M" as const }, { version: 8, errorCorrectionLevel: "L" as const }]) {
    try {
      return QRCode.create(url, options).modules;
    } catch {
      // no cabe: se prueba la siguiente
    }
  }
  return QRCode.create(url, { errorCorrectionLevel: "L" }).modules;
}

function qrSvg(url: string, mm: number): string {
  const m = qrMatrix(url);
  let path = "";
  for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.get(y, x)) path += `M${x} ${y}h1v1h-1z`;
  // 4 módulos de margen blanco, necesarios para que se pueda leer.
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Código QR de la DGII" width="${mm}mm" height="${mm}mm" viewBox="-4 -4 ${m.size + 8} ${m.size + 8}" shape-rendering="crispEdges"><path fill="#000" d="${path}"/></svg>`;
}

// ---------- HTML de 80 mm ----------

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function renderHtml(title: string, blocks: Block[], { autoPrint = false } = {}): string {
  const body = blocks
    .map((b) => {
      if (b.type === "line") return "<hr>";
      if (b.type === "row") return `<div class="row${b.strong ? " strong" : ""}"><span>${esc(b.left)}</span><span>${esc(b.right)}</span></div>`;
      if (b.type === "qr") return `<div class="qr">${qrSvg(b.url, 34)}${b.captions.map((c) => `<p>${esc(c)}</p>`).join("")}</div>`;
      return `<p class="${b.type}">${esc(b.text)}</p>`;
    })
    .join("\n");
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>
@page { size: 80mm auto; margin: 0; }
* { box-sizing: border-box; margin: 0; }
body { width: 80mm; max-width: 100%; margin: 0 auto; padding: 4mm; font: 12px/1.35 ui-monospace, Menlo, Consolas, monospace; color: #000; background: #fff; }
.title { font-size: 16px; font-weight: 700; text-align: center; }
.center { text-align: center; } .strong { font-weight: 700; } .small { font-size: 10px; overflow-wrap: anywhere; }
hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
.row { display: flex; justify-content: space-between; gap: 8px; } .row span:first-child { overflow-wrap: anywhere; } .row span:last-child { white-space: nowrap; text-align: right; }
.row.strong { font-size: 13px; } .qr { font-size: 11px; } .qr svg { display: block; margin: 0 auto; }
.print { display: block; margin: 12px auto 0; padding: 10px 20px; font: inherit; } @media print { .print { display: none; } }
</style></head><body>
${body}
<button class="print" onclick="print()">Imprimir</button>${autoPrint ? "\n<script>addEventListener('load', () => print())</script>" : ""}
</body></html>`;
}

// ---------- PDF ----------

const MM = 72 / 25.4;
/** Las fuentes estándar del PDF solo tienen Latin-1: lo demás (emojis, otros alfabetos) se cambia por "?". */
const latin = (s: string) => s.replace(/−/g, "-").replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "?");

function wrap(value: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of latin(value).split(/\s+/)) {
    let rest = word;
    const joined = line ? `${line} ${rest}` : rest;
    if (font.widthOfTextAtSize(joined, size) <= width) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    // Una palabra más larga que el papel se corta.
    while (font.widthOfTextAtSize(rest, size) > width) {
      let cut = rest.length - 1;
      while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > width) cut--;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    line = rest;
  }
  return [...lines, line];
}

/** El mismo contenido en un PDF de 80 mm de ancho y del largo que haga falta. */
export async function renderPdf(title: string, blocks: Block[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const width = 80 * MM;
  const margin = 4 * MM;
  const inner = width - margin * 2;
  type Op = (y: number, page: ReturnType<typeof pdf.addPage>) => void;
  const ops: { height: number; draw: Op }[] = [];
  const textLine = (value: string, font: PDFFont, size: number, align: "left" | "center" = "left") => {
    for (const l of wrap(value, font, size, inner)) {
      const x = align === "center" ? margin + (inner - font.widthOfTextAtSize(l, size)) / 2 : margin;
      ops.push({ height: size * 1.35, draw: (y, page) => page.drawText(l, { x, y: y - size, size, font }) });
    }
  };
  for (const b of blocks) {
    if (b.type === "line") {
      ops.push({ height: 9, draw: (y, page) => page.drawLine({ start: { x: margin, y: y - 4 }, end: { x: width - margin, y: y - 4 }, thickness: 0.6, dashArray: [2, 2] }) });
    } else if (b.type === "row") {
      const font = b.strong ? bold : regular;
      const size = b.strong ? 9.5 : 8.5;
      const right = latin(b.right);
      const rightWidth = font.widthOfTextAtSize(right, size);
      wrap(b.left, font, size, inner - rightWidth - 6).forEach((l, i) => {
        ops.push({
          height: size * 1.35,
          draw: (y, page) => {
            page.drawText(l, { x: margin, y: y - size, size, font });
            if (i === 0) page.drawText(right, { x: width - margin - rightWidth, y: y - size, size, font });
          },
        });
      });
    } else if (b.type === "qr") {
      const m = qrMatrix(b.url);
      const side = 34 * MM;
      const cell = side / (m.size + 8);
      ops.push({
        height: side,
        draw: (y, page) => {
          let path = "";
          for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.get(r, c)) path += `M${(c + 4) * cell} ${(r + 4) * cell}h${cell}v${cell}h${-cell}z`;
          page.drawSvgPath(path, { x: (width - side) / 2, y, borderWidth: 0 });
        },
      });
      for (const c of b.captions) textLine(c, regular, 8);
    } else if (b.type === "title") textLine(b.text, bold, 12, "center");
    else if (b.type === "center") textLine(b.text, regular, 8.5, "center");
    else if (b.type === "strong") textLine(b.text, bold, 9.5);
    else textLine(b.text, regular, b.type === "small" ? 7 : 8.5);
  }
  const height = ops.reduce((s, o) => s + o.height, 0) + margin * 2;
  const page = pdf.addPage([width, height]);
  let y = height - margin;
  for (const op of ops) {
    op.draw(y, page);
    y -= op.height;
  }
  return pdf.save();
}
