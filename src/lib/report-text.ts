// Texto del reporte en CSV.
import { CHANNEL_LABEL, PAYMENT_SOURCE_LABEL } from "./labels";
import { centsToPlain, DEFAULT_CURRENCY_SYMBOL } from "./money";
import { formatHour } from "./time";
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

/** CSV del reporte. Los encabezados de monto llevan el símbolo de la moneda del negocio. */
export function reportToCsv(r: Report, symbol: string = DEFAULT_CURRENCY_SYMBOL): string {
  const t = r.totals;
  const lines: string[] = [];
  if (r.kind === "shift") lines.push(row("Turno", r.shift.business_date, "Abrió", r.shift.opened_by, "Estado", r.shift.status === "open" ? "Abierto" : "Cerrado"));
  else lines.push(row("Desde", r.from, "Hasta", r.to, "Turnos", r.shifts.length));
  if (r.channel) lines.push(row("Filtro de canal", CHANNEL_LABEL[r.channel]));
  lines.push("");
  lines.push(row("Cuadre general", symbol));
  if (r.kind === "shift") lines.push(row("Fondo inicial", centsToPlain(r.totals.opening_cash_cents)));
  lines.push(row("Ventas en efectivo", centsToPlain(t.sales_cash_cents)));
  lines.push(row("Ventas por transferencia", centsToPlain(t.sales_transfer_cents)));
  lines.push(row("Ventas pagadas antes con abono", centsToPlain(t.sales_prepaid_cents)));
  lines.push(row("Ventas totales", centsToPlain(t.sales_total_cents)));
  lines.push(row("Abonos en efectivo (recibidos menos devueltos)", centsToPlain(t.deposits_cash_cents)));
  lines.push(row("Abonos por transferencia o tarjeta (recibidos menos devueltos)", centsToPlain(t.deposits_transfer_cents)));
  lines.push(row("Gastos de caja", centsToPlain(t.expenses_cash_cents)));
  lines.push(row("Gastos por transferencia", centsToPlain(t.expenses_transfer_cents)));
  lines.push(row("Gastos totales", centsToPlain(t.expenses_total_cents)));
  if (r.kind === "shift") lines.push(row("Efectivo esperado en caja", centsToPlain(r.totals.expected_cash_cents)));
  if (r.kind === "shift" && r.closing) {
    lines.push(row("Efectivo contado", centsToPlain(r.closing.counted_cash_cents)));
    lines.push(row("Diferencia", centsToPlain(r.closing.difference_cents)));
  }
  lines.push(row(r.kind === "shift" ? "Balance neto del día" : "Balance neto del rango", centsToPlain(t.net_balance_cents)));
  if (r.profit?.complete) {
    lines.push(row("Costo de lo vendido", centsToPlain(r.profit.cost_cents)));
    lines.push(row("Compras de insumos (ya están en el costo)", centsToPlain(r.profit.supply_expenses_cents)));
    lines.push(row("Utilidades", centsToPlain(r.profit.profit_cents)));
  } else if (r.profit && r.profit.missing_products.length > 0) {
    lines.push(row("Falta el costo de", r.profit.missing_products.join(", ")));
  }
  if (r.kind === "range") {
    lines.push("");
    lines.push(row("Turnos del rango", "Abrió", "Estado", `Ventas ${symbol}`, `Gastos ${symbol}`, `Efectivo esperado ${symbol}`, `Efectivo contado ${symbol}`, `Diferencia ${symbol}`));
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
  lines.push(row("Ventas por canal", "Cantidad", `Efectivo ${symbol}`, `Transferencia ${symbol}`, `Abono anterior ${symbol}`, `Total ${symbol}`));
  for (const c of r.by_channel) {
    lines.push(row(CHANNEL_LABEL[c.channel], c.count, centsToPlain(c.cash_cents), centsToPlain(c.transfer_cents), centsToPlain(c.prepaid_cents), centsToPlain(c.total_cents)));
  }
  lines.push("");
  lines.push(row("Gastos por categoría", "Origen", "Registros", `Total ${symbol}`));
  for (const g of r.by_category) {
    lines.push(row(g.category_name, PAYMENT_SOURCE_LABEL[g.payment_source], g.count, centsToPlain(g.total_cents)));
  }
  lines.push("");
  lines.push(row("Productos más vendidos", "Unidades", `Total ${symbol}`));
  for (const p of r.top_products) lines.push(row(p.item_name, p.units, centsToPlain(p.total_cents)));
  lines.push("");
  if (r.kind === "range") {
    lines.push(row("Fecha", `Ventas ${symbol}`, `Gastos ${symbol}`));
    for (const d of r.daily) lines.push(row(d.date, centsToPlain(d.sales_cents), centsToPlain(d.expenses_cents)));
    lines.push("");
  }
  lines.push(row("Hora", `Ventas ${symbol}`, `Gastos ${symbol}`));
  for (const h of r.hourly) lines.push(row(formatHour(h.hour), centsToPlain(h.sales_cents), centsToPlain(h.expenses_cents)));
  return lines.join("\r\n") + "\r\n";
}
