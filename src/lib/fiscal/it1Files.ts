import "server-only";
import { PDFDocument, StandardFonts } from "pdf-lib";
import writeExcelFile, { type Row } from "write-excel-file/node";
import { formatRD } from "../money";
import { type It1Report, settlementRows } from "./it1ReportService";
import type { FiscalProfile } from "./profile";
import { formatTaxId } from "./tax-id";
import { PAYMENT_KEYS, PAYMENT_LABELS } from "./types";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const periodLabel = (period: string) => `${MONTHS[Number(period.slice(4)) - 1]} de ${period.slice(0, 4)}`;

type Table = { title: string; headers: string[]; rows: (string | { cents: number })[][]; strong: Set<number> };

/** Las tablas del reporte, comunes al Excel y al PDF. */
function tables(r: It1Report): Table[] {
  const c = (cents: number) => ({ cents });
  const signed = (k: It1Report["by_kind"][number], v: number) => c(k.sign * v);
  const kinds = r.by_kind.map((k) => [
    `${k.types} ${k.label}`,
    String(k.count),
    signed(k, k.net_cents),
    signed(k, k.itbis18_cents + k.itbis16_cents),
    signed(k, k.total_cents),
  ]);
  const settlement = settlementRows(r.settlement);
  return [
    {
      title: "Ventas por tipo de comprobante",
      headers: ["Tipo", "Cantidad", "Sin ITBIS", "ITBIS", "Total"],
      rows: [...kinds, ["Neto del mes", "", c(r.net.net_cents), c(r.net.itbis18_cents + r.net.itbis16_cents), c(r.net.total_cents)]],
      strong: new Set([kinds.length]),
    },
    {
      title: "Formas de pago (con ITBIS)",
      headers: ["Forma", "Cobrado", "Notas de crédito", "Neto"],
      rows: PAYMENT_KEYS.map((k) => [PAYMENT_LABELS[k], c(r.payments.gross[k]), c(-r.payments.credit_notes[k]), c(r.payments.net[k])]),
      strong: new Set(),
    },
    {
      title: "Liquidación preliminar del ITBIS",
      headers: ["Concepto", "Casilla", "Monto"],
      rows: settlement.map((s) => [s.label, s.box, c(s.cents)]),
      strong: new Set(settlement.flatMap((s, i) => (s.strong ? [i] : []))),
    },
  ];
}

export async function it1Xlsx(profile: FiscalProfile, report: It1Report): Promise<Buffer> {
  const sheets = tables(report).map((t) => {
    const data: Row[] = [
      [{ value: `${profile.legal_name} · RNC ${formatTaxId(profile.rnc)}`, fontWeight: "bold" }],
      [{ value: `${t.title}, ${periodLabel(report.period)}` }],
      [],
      t.headers.map((h, i) => ({ value: h, fontWeight: "bold", backgroundColor: "#E5E7EB", align: i === 0 ? "left" : "right" })),
      ...t.rows.map((row, i) =>
        row.map((v, column) => {
          const fontWeight = t.strong.has(i) ? ("bold" as const) : undefined;
          if (typeof v !== "string") return { value: v.cents / 100, type: Number, format: "#,##0.00", fontWeight };
          return t.headers[column] === "Cantidad" && v ? { value: Number(v), type: Number, fontWeight } : { value: v, type: String, fontWeight };
        }),
      ),
      ...(t.title.startsWith("Liquidación") ? [[], ...report.notes.map((n) => [{ value: n }])] : []),
    ];
    return { data, sheet: t.title.split(" (")[0].slice(0, 31), columns: t.headers.map((_, i) => ({ width: i === 0 ? 48 : 18 })) };
  });
  return writeExcelFile(sheets).toBuffer();
}

export async function it1Pdf(profile: FiscalProfile, report: It1Report): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Reporte de apoyo IT-1 ${report.period}`);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const [W, H, M] = [612, 792, 38];
  let page = pdf.addPage([W, H]);
  let y = H - M;
  const clean = (s: string) => s.replace(/−/g, "-").replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "?");
  const space = (needed: number) => {
    if (y - needed >= M) return;
    page = pdf.addPage([W, H]);
    y = H - M;
  };
  const write = (value: string, size: number, font = regular) => {
    let line = "";
    const flush = () => {
      space(size * 1.4);
      page.drawText(line, { x: M, y: y - size, size, font });
      y -= size * 1.4;
    };
    for (const word of clean(value).split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > W - 2 * M) {
        flush();
        line = word;
      } else line = next;
    }
    flush();
  };
  write(profile.legal_name, 14, bold);
  write(`RNC ${formatTaxId(profile.rnc)}`, 10);
  write(`Reporte de apoyo para el IT-1 y Anexo A, ${periodLabel(report.period)}`, 11);
  y -= 8;
  for (const t of tables(report)) {
    space(70);
    write(t.title, 11, bold);
    y -= 2;
    // Primera columna ancha; las demás, alineadas a la derecha.
    const others = t.headers.length - 1;
    const colWidth = others > 3 ? 82 : 95;
    const right = (i: number) => W - M - (others - i) * colWidth;
    const row = (cells: string[], strong: boolean) => {
      space(15);
      const font = strong ? bold : regular;
      cells.forEach((cell, i) => {
        const value = clean(cell);
        page.drawText(value, { x: i === 0 ? M : right(i) - font.widthOfTextAtSize(value, 9), y: y - 10, size: 9, font });
      });
      y -= 14;
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, opacity: 0.3 });
    };
    row(t.headers, true);
    t.rows.forEach((r, i) => row(r.map((v) => (typeof v === "string" ? v : formatRD(v.cents, "RD$"))), t.strong.has(i)));
    y -= 14;
  }
  for (const n of report.notes) write(`- ${n}`, 8.5);
  return pdf.save();
}
