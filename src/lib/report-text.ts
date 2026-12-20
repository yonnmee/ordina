// Textos del reporte: CSV y resumen para WhatsApp (se usan en servidor y navegador).
import { CHANNEL_LABEL, EXPENSE_CATEGORY_LABEL, PAYMENT_SOURCE_LABEL } from "./labels";
import { centsToPlain, describeDifference, formatRD } from "./money";
import { formatBusinessDate, formatHour } from "./time";
import type { Report } from "./types";

function csvCell(value: string | number): string {
  const s = String(value);
  // Evita fórmulas al abrir en Excel.
  const isNumber = /^-?\d+(\.\d+)?$/.test(s);
  const safe = !isNumber && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function row(...cells: (string | number)[]): string {
  return cells.map(csvCell).join(",");
}

export function reportToCsv(r: Report): string {
  const t = r.totals;
  const lines: string[] = [];
  lines.push(row("Turno", r.shift.business_date, "Abrió", r.shift.opened_by, "Estado", r.shift.status === "open" ? "Abierto" : "Cerrado"));
  if (r.channel) lines.push(row("Filtro de canal", CHANNEL_LABEL[r.channel]));
  lines.push("");
  lines.push(row("Cuadre general", "RD$"));
  lines.push(row("Fondo inicial", centsToPlain(t.opening_cash_cents)));
  lines.push(row("Ventas en efectivo", centsToPlain(t.sales_cash_cents)));
  lines.push(row("Ventas por transferencia", centsToPlain(t.sales_transfer_cents)));
  lines.push(row("Ventas totales", centsToPlain(t.sales_total_cents)));
  lines.push(row("Gastos de caja", centsToPlain(t.expenses_cash_cents)));
  lines.push(row("Gastos por transferencia", centsToPlain(t.expenses_transfer_cents)));
  lines.push(row("Gastos totales", centsToPlain(t.expenses_total_cents)));
  lines.push(row("Efectivo esperado en caja", centsToPlain(t.expected_cash_cents)));
  if (r.closing) {
    lines.push(row("Efectivo contado", centsToPlain(r.closing.counted_cash_cents)));
    lines.push(row("Diferencia", centsToPlain(r.closing.difference_cents)));
  }
  lines.push(row("Balance neto del día", centsToPlain(t.net_balance_cents)));
  lines.push("");
  lines.push(row("Ventas por canal", "Cantidad", "Efectivo RD$", "Transferencia RD$", "Total RD$"));
  for (const c of r.by_channel) {
    lines.push(row(CHANNEL_LABEL[c.channel], c.count, centsToPlain(c.cash_cents), centsToPlain(c.transfer_cents), centsToPlain(c.total_cents)));
  }
  lines.push("");
  lines.push(row("Gastos por categoría", "Origen", "Registros", "Total RD$"));
  for (const g of r.by_category) {
    lines.push(row(EXPENSE_CATEGORY_LABEL[g.category], PAYMENT_SOURCE_LABEL[g.payment_source], g.count, centsToPlain(g.total_cents)));
  }
  lines.push("");
  lines.push(row("Productos más vendidos", "Unidades", "Total RD$"));
  for (const p of r.top_products) lines.push(row(p.item_name, p.units, centsToPlain(p.total_cents)));
  lines.push("");
  lines.push(row("Hora", "Ventas RD$", "Gastos RD$"));
  for (const h of r.hourly) lines.push(row(formatHour(h.hour), centsToPlain(h.sales_cents), centsToPlain(h.expenses_cents)));
  return lines.join("\r\n") + "\r\n";
}

export function reportToWhatsApp(r: Report): string {
  const t = r.totals;
  const out: string[] = [];
  out.push(`*Sandra Empanadas · Cierre ${formatBusinessDate(r.shift.business_date)}*`);
  out.push(`Turno de ${r.shift.opened_by} · ${r.shift.status === "open" ? "Abierto" : "Cerrado"}`);
  out.push("");
  out.push(`Fondo inicial: ${formatRD(t.opening_cash_cents)}`);
  out.push(`Ventas totales: ${formatRD(t.sales_total_cents)} (${t.sales_count} ventas)`);
  out.push(`  • Efectivo: ${formatRD(t.sales_cash_cents)}`);
  out.push(`  • Transferencia: ${formatRD(t.sales_transfer_cents)}`);
  for (const c of r.by_channel) out.push(`  • ${CHANNEL_LABEL[c.channel]}: ${formatRD(c.total_cents)}`);
  out.push(`Gastos totales: ${formatRD(t.expenses_total_cents)}`);
  out.push(`  • De caja: ${formatRD(t.expenses_cash_cents)}`);
  out.push(`  • Por transferencia: ${formatRD(t.expenses_transfer_cents)}`);
  out.push(`Efectivo esperado en caja: ${formatRD(t.expected_cash_cents)}`);
  if (r.closing) {
    out.push(`Efectivo contado: ${formatRD(r.closing.counted_cash_cents)}`);
    out.push(`Cuadre: ${describeDifference(r.closing.difference_cents)}`);
  }
  out.push(`Balance neto del día: ${formatRD(t.net_balance_cents)}`);
  if (r.top_products.length > 0) {
    out.push("");
    out.push("Más vendidos:");
    for (const p of r.top_products.slice(0, 5)) out.push(`  • ${p.item_name}: ${p.units}`);
  }
  if (r.channel) {
    out.push("");
    out.push(`(Canal y productos filtrados: ${CHANNEL_LABEL[r.channel]})`);
  }
  return out.join("\n");
}
