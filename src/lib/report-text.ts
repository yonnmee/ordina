// Textos del reporte: CSV y resumen para WhatsApp (se usan en servidor y navegador).
import { CHANNEL_LABEL, PAYMENT_SOURCE_LABEL } from "./labels";
import { centsToPlain, describeDifference, formatRD } from "./money";
import { formatBusinessDate, formatDateRange, formatHour } from "./time";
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
  if (r.kind === "shift") lines.push(row("Turno", r.shift.business_date, "Abrió", r.shift.opened_by, "Estado", r.shift.status === "open" ? "Abierto" : "Cerrado"));
  else lines.push(row("Desde", r.from, "Hasta", r.to, "Turnos", r.shifts.length));
  if (r.channel) lines.push(row("Filtro de canal", CHANNEL_LABEL[r.channel]));
  lines.push("");
  lines.push(row("Cuadre general", "RD$"));
  if (r.kind === "shift") lines.push(row("Fondo inicial", centsToPlain(r.totals.opening_cash_cents)));
  lines.push(row("Ventas en efectivo", centsToPlain(t.sales_cash_cents)));
  lines.push(row("Ventas por transferencia", centsToPlain(t.sales_transfer_cents)));
  lines.push(row("Ventas totales", centsToPlain(t.sales_total_cents)));
  lines.push(row("Gastos de caja", centsToPlain(t.expenses_cash_cents)));
  lines.push(row("Gastos por transferencia", centsToPlain(t.expenses_transfer_cents)));
  lines.push(row("Gastos totales", centsToPlain(t.expenses_total_cents)));
  if (r.kind === "shift") lines.push(row("Efectivo esperado en caja", centsToPlain(r.totals.expected_cash_cents)));
  if (r.kind === "shift" && r.closing) {
    lines.push(row("Efectivo contado", centsToPlain(r.closing.counted_cash_cents)));
    lines.push(row("Diferencia", centsToPlain(r.closing.difference_cents)));
  }
  lines.push(row(r.kind === "shift" ? "Balance neto del día" : "Balance neto del rango", centsToPlain(t.net_balance_cents)));
  if (r.kind === "range") {
    lines.push("");
    lines.push(row("Turnos del rango", "Abrió", "Estado", "Ventas RD$", "Gastos RD$", "Efectivo esperado RD$", "Efectivo contado RD$", "Diferencia RD$"));
    for (const s of r.shifts) {
      lines.push(
        row(
          s.business_date,
          s.opened_by,
          s.status === "open" ? "Abierto" : "Cerrado",
          centsToPlain(s.totals.sales_total_cents),
          centsToPlain(s.totals.expenses_total_cents),
          centsToPlain(s.totals.expected_cash_cents),
          s.closing ? centsToPlain(s.closing.counted_cash_cents) : "",
          s.closing ? centsToPlain(s.closing.difference_cents) : "",
        ),
      );
    }
  }
  lines.push("");
  lines.push(row("Ventas por canal", "Cantidad", "Efectivo RD$", "Transferencia RD$", "Total RD$"));
  for (const c of r.by_channel) {
    lines.push(row(CHANNEL_LABEL[c.channel], c.count, centsToPlain(c.cash_cents), centsToPlain(c.transfer_cents), centsToPlain(c.total_cents)));
  }
  lines.push("");
  lines.push(row("Gastos por categoría", "Origen", "Registros", "Total RD$"));
  for (const g of r.by_category) {
    lines.push(row(g.category_name, PAYMENT_SOURCE_LABEL[g.payment_source], g.count, centsToPlain(g.total_cents)));
  }
  lines.push("");
  lines.push(row("Productos más vendidos", "Unidades", "Total RD$"));
  for (const p of r.top_products) lines.push(row(p.item_name, p.units, centsToPlain(p.total_cents)));
  lines.push("");
  if (r.kind === "range") {
    lines.push(row("Fecha", "Ventas RD$", "Gastos RD$"));
    for (const d of r.daily) lines.push(row(d.date, centsToPlain(d.sales_cents), centsToPlain(d.expenses_cents)));
    lines.push("");
  }
  lines.push(row("Hora", "Ventas RD$", "Gastos RD$"));
  for (const h of r.hourly) lines.push(row(formatHour(h.hour), centsToPlain(h.sales_cents), centsToPlain(h.expenses_cents)));
  return lines.join("\r\n") + "\r\n";
}

export function reportToWhatsApp(r: Report): string {
  const t = r.totals;
  const out: string[] = [];
  if (r.kind === "shift") {
    out.push(`*Sandra Empanadas · Cierre ${formatBusinessDate(r.shift.business_date)}*`);
    out.push(`Turno de ${r.shift.opened_by} · ${r.shift.status === "open" ? "Abierto" : "Cerrado"}`);
    out.push("");
    out.push(`Fondo inicial: ${formatRD(r.totals.opening_cash_cents)}`);
  } else {
    out.push(`*Sandra Empanadas · Cierres ${formatDateRange(r.from, r.to)}*`);
    out.push(`${r.shifts.length} ${r.shifts.length === 1 ? "turno" : "turnos"}${r.shifts.some((s) => s.status === "open") ? " (incluye el turno abierto)" : ""}`);
    out.push("");
  }
  out.push(`Ventas totales: ${formatRD(t.sales_total_cents)} (${t.sales_count} ventas)`);
  out.push(`  • Efectivo: ${formatRD(t.sales_cash_cents)}`);
  out.push(`  • Transferencia: ${formatRD(t.sales_transfer_cents)}`);
  for (const c of r.by_channel) out.push(`  • ${CHANNEL_LABEL[c.channel]}: ${formatRD(c.total_cents)}`);
  out.push(`Gastos totales: ${formatRD(t.expenses_total_cents)}`);
  out.push(`  • De caja: ${formatRD(t.expenses_cash_cents)}`);
  out.push(`  • Por transferencia: ${formatRD(t.expenses_transfer_cents)}`);
  if (r.kind === "shift") out.push(`Efectivo esperado en caja: ${formatRD(r.totals.expected_cash_cents)}`);
  if (r.kind === "shift" && r.closing) {
    out.push(`Efectivo contado: ${formatRD(r.closing.counted_cash_cents)}`);
    out.push(`Cuadre: ${describeDifference(r.closing.difference_cents)}`);
  }
  out.push(`Balance neto ${r.kind === "shift" ? "del día" : "del rango"}: ${formatRD(t.net_balance_cents)}`);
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
