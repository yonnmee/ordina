// Archivos planos de envío de datos de la DGII: 606 (compras), 607 (ventas) y 608 (anulados).
// Un registro por línea, campos separados por "|", sin títulos de columna, montos con punto decimal y fechas AAAAMMDD.
// Todo es ASCII (dígitos y letras), que también es UTF-8 válido. Funciones puras: reciben las filas ya leídas.
import {
  CONSUMER_INVOICE_THRESHOLD_CENTS,
  dgiiAmount,
  dgiiDate,
  type IncomeType,
  type IsrRetentionType,
  parseNcf,
  type PurchasePaymentForm,
  type PurchaseType,
} from "../dgii.ts";
import { isValidCedula, isValidRnc } from "./tax-id.ts";
import { type FiscalMode, NO_PAYMENTS, PAYMENT_KEYS, type Payments, paymentsTotal, type VoidCode, isVoidCode } from "./types.ts";

export const FORMATS = ["606", "607", "608"] as const;
export type Format = (typeof FORMATS)[number];

/** Máximo de registros por archivo (instructivos de la DGII). El del 606 no se encontró publicado: se usa el del 607. */
const MAX_ROWS: Record<Format, number> = { "606": 65_000, "607": 65_000, "608": 4_999 };
/** Largo máximo de un monto: 12 posiciones con el punto (999,999,999.99). */
const MAX_AMOUNT_LENGTH = 12;

export type RowError = { row: number; ncf: string; message: string };
export type ExportResult = {
  format: Format;
  period: string;
  file_name: string;
  /** false si el modo electrónico libera de enviarlo. */
  required: boolean;
  columns: readonly string[];
  rows: string[][];
  errors: RowError[];
  warnings: string[];
};

const PERIOD = /^20\d{2}(0[1-9]|1[0-2])$/;
export const isPeriod = (value: unknown): value is string => typeof value === "string" && PERIOD.test(value);

/** "202612" → { from: "2026-12-01", to: "2026-12-31" }. */
export function periodRange(period: string): { from: string; to: string } {
  if (!isPeriod(period)) throw new Error("Período no válido (AAAAMM).");
  const [y, m] = [Number(period.slice(0, 4)), Number(period.slice(4))];
  return { from: `${period.slice(0, 4)}-${period.slice(4)}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}

export const exportFileName = (format: Format, rnc: string, period: string) => `DGII_F_${format}_${rnc}_${period}.TXT`;

/**
 * Texto del archivo. La primera línea es la de control que genera la herramienta de la DGII
 * (formato|RNC|período|cantidad de registros); `controlLine: false` la omite.
 */
export function toTxt(result: Pick<ExportResult, "format" | "period" | "rows">, rnc: string, { controlLine = true } = {}): string {
  const lines = result.rows.map((r) => r.join("|"));
  if (controlLine) lines.unshift([result.format, rnc, result.period, result.rows.length].join("|"));
  const text = lines.map((l) => `${l}\r\n`).join("");
  if (/[^\x20-\x7E\r\n]/.test(text)) throw new Error("El archivo tiene caracteres que la DGII no acepta.");
  return text;
}

// ---------- Piezas comunes ----------

function money(cents: number, field: string): string {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error(`${field}: el monto no es válido.`);
  const text = dgiiAmount(cents);
  if (text.length > MAX_AMOUNT_LENGTH) throw new Error(`${field}: el monto pasa de ${MAX_AMOUNT_LENGTH} posiciones.`);
  return text;
}
/** Los montos opcionales van en blanco cuando son cero. */
const optional = (cents: number, field: string) => (cents === 0 ? "" : money(cents, field));

function idType(id: string): "1" | "2" {
  if (id.length === 9) return "1";
  if (id.length === 11) return "2";
  throw new Error("El RNC debe tener 9 dígitos y la cédula 11.");
}

/** Un NCF modificado puede ser de antes de mayo de 2018, con 19 posiciones. */
function modified(ncf: string | null): string {
  if (!ncf) return "";
  const clean = ncf.trim().toUpperCase();
  if (!parseNcf(clean) && !/^[A-Z]\d{18}$/.test(clean)) throw new Error(`NCF modificado no válido: ${ncf}.`);
  return clean;
}

const NOTE_TYPES = new Set(["03", "04", "33", "34"]);

/** Arma todas las filas y junta los errores, en vez de parar en el primero. */
function collect<T extends { ncf: string }>(items: T[], format: Format, row: (item: T) => string[]) {
  const rows: string[][] = [];
  const errors: RowError[] = [];
  items.forEach((item, i) => {
    try {
      rows.push(row(item));
    } catch (error) {
      errors.push({ row: i + 1, ncf: item.ncf, message: (error as Error).message });
    }
  });
  const seen = new Set<string>();
  for (const r of rows) {
    // 606: el mismo NCF puede venir de dos proveedores distintos. En 607 y 608 el NCF es del propio negocio.
    const key = format === "606" ? `${r[0]}|${r[3]}` : format === "607" ? r[2] : r[0];
    if (seen.has(key)) errors.push({ row: 0, ncf: key, message: "Comprobante repetido en el archivo." });
    seen.add(key);
  }
  if (items.length > MAX_ROWS[format]) errors.push({ row: 0, ncf: "", message: `El ${format} admite hasta ${MAX_ROWS[format]} registros.` });
  return { rows, errors };
}

const idWarning = (list: { ncf: string; id: string | null }[]) => {
  const bad = list.filter((r) => r.id && !(r.id.length === 9 ? isValidRnc(r.id) : isValidCedula(r.id)));
  return bad.length ? [`RNC o cédula con dígito verificador fuera de regla en: ${bad.map((r) => r.ncf).join(", ")}. Confírmalos en la DGII.`] : [];
};

// ---------- 606: compras de bienes y servicios ----------

/** Un comprobante recibido de un proveedor, o emitido por el negocio para sustentar una compra. Montos en centavos. */
export type PurchaseRecord = {
  supplier_id: string;
  purchase_type: PurchaseType;
  ncf: string;
  modified_ncf: string | null;
  invoice_date: string;
  payment_date: string | null;
  services_cents: number;
  goods_cents: number;
  itbis_cents: number;
  itbis_withheld_cents: number;
  itbis_proportional_cents: number;
  itbis_to_cost_cents: number;
  isr_retention_type: IsrRetentionType | null;
  isr_withheld_cents: number;
  selective_tax_cents: number;
  other_taxes_cents: number;
  tip_cents: number;
  payment_form: PurchasePaymentForm;
};

export const FORMAT_606_COLUMNS = [
  "RNC o Cédula",
  "Tipo Id",
  "Tipo de Bienes y Servicios Comprados",
  "NCF",
  "NCF o Documento Modificado",
  "Fecha Comprobante",
  "Fecha Pago",
  "Monto Facturado en Servicios",
  "Monto Facturado en Bienes",
  "Total Monto Facturado",
  "ITBIS Facturado",
  "ITBIS Retenido",
  "ITBIS sujeto a Proporcionalidad (Art. 349)",
  "ITBIS llevado al Costo",
  "ITBIS por Adelantar",
  "ITBIS percibido en compras",
  "Tipo de Retención en ISR",
  "Monto Retención Renta",
  "ISR Percibido en compras",
  "Impuesto Selectivo al Consumo",
  "Otros Impuestos/Tasas",
  "Monto Propina Legal",
  "Forma de Pago",
] as const;

/** Tipos que sustentan una compra. Consumo (02/32) no da crédito fiscal ni va en el 606. */
const PURCHASE_NCF_TYPES = new Set(["01", "03", "04", "11", "13", "14", "15", "17", "31", "33", "34", "41", "43", "44", "45", "47"]);

/** Motivo por el que un comprobante no puede registrarse como compra, o null. */
export function purchaseNcfError(ncf: string, modifiedNcf: string | null): string | null {
  const parsed = parseNcf(ncf);
  if (!parsed) return `El NCF ${ncf} no es válido.`;
  if (parsed.type === "02" || parsed.type === "32") return "Una factura de consumo no sustenta crédito fiscal: pide un comprobante de crédito fiscal.";
  if (!PURCHASE_NCF_TYPES.has(parsed.type)) return `El NCF ${ncf} no se usa para sustentar compras.`;
  if (NOTE_TYPES.has(parsed.type) && !modifiedNcf) return "Una nota de crédito o débito necesita el NCF que modifica.";
  if (!NOTE_TYPES.has(parsed.type) && modifiedNcf) return "Solo las notas de crédito o débito llevan NCF modificado.";
  return null;
}

/** Fila del 606, 23 columnas. Las dos percepciones no están habilitadas por la DGII y van en blanco. */
export function row606(p: PurchaseRecord): string[] {
  const problem = purchaseNcfError(p.ncf, p.modified_ncf);
  if (problem) throw new Error(problem);
  if (p.itbis_withheld_cents > p.itbis_cents) throw new Error("El ITBIS retenido no puede ser mayor que el facturado.");
  if (p.itbis_to_cost_cents + p.itbis_proportional_cents > p.itbis_cents) {
    throw new Error("El ITBIS al costo más el sujeto a proporcionalidad no puede pasar del facturado.");
  }
  if (p.itbis_withheld_cents > 0 && !p.payment_date) throw new Error("El ITBIS retenido necesita la fecha de pago.");
  if (p.isr_withheld_cents > 0 && (!p.payment_date || !p.isr_retention_type)) {
    throw new Error("La retención de ISR necesita la fecha de pago y el tipo de retención.");
  }
  if (p.isr_retention_type && !p.isr_withheld_cents) throw new Error("Falta el monto de la retención de ISR.");
  const billed = p.services_cents + p.goods_cents;
  if (!(billed > 0)) throw new Error("El monto facturado debe ser mayor que cero.");
  return [
    p.supplier_id,
    idType(p.supplier_id),
    String(p.purchase_type).padStart(2, "0"),
    p.ncf.toUpperCase(),
    modified(p.modified_ncf),
    dgiiDate(p.invoice_date),
    dgiiDate(p.payment_date),
    optional(p.services_cents, "Monto en servicios"),
    optional(p.goods_cents, "Monto en bienes"),
    money(billed, "Total facturado"),
    optional(p.itbis_cents, "ITBIS facturado"),
    optional(p.itbis_withheld_cents, "ITBIS retenido"),
    optional(p.itbis_proportional_cents, "ITBIS sujeto a proporcionalidad"),
    optional(p.itbis_to_cost_cents, "ITBIS llevado al costo"),
    optional(p.itbis_cents - p.itbis_to_cost_cents, "ITBIS por adelantar"),
    "",
    p.isr_retention_type ? String(p.isr_retention_type).padStart(2, "0") : "",
    optional(p.isr_withheld_cents, "Retención de renta"),
    "",
    optional(p.selective_tax_cents, "Impuesto selectivo"),
    optional(p.other_taxes_cents, "Otros impuestos"),
    optional(p.tip_cents, "Propina legal"),
    String(p.payment_form).padStart(2, "0"),
  ];
}

export function export606(input: { rnc: string; period: string; mode: FiscalMode; purchases: PurchaseRecord[] }): ExportResult {
  const { rnc, period, mode } = input;
  // En modo electrónico solo van las compras con serie B: los e-CF ya los tiene la DGII.
  const list = mode === "ELECTRONIC" ? input.purchases.filter((p) => parseNcf(p.ncf)?.series !== "E") : input.purchases;
  const { rows, errors } = collect(list, "606", row606);
  const warnings = idWarning(list.map((p) => ({ ncf: p.ncf, id: p.supplier_id })));
  const own = input.purchases.filter((p) => !list.includes(p) && ["43", "47"].includes(parseNcf(p.ncf)?.type ?? "")).length;
  if (own > 0) {
    warnings.push(
      `Hay ${own} comprobante(s) electrónico(s) de gastos menores (E43) fuera del archivo. Las preguntas frecuentes de la DGII dicen que esos sí se informan en el 606: confírmalo con tu contador.`,
    );
  }
  return { format: "606", period, file_name: exportFileName("606", rnc, period), required: true, columns: FORMAT_606_COLUMNS, rows, errors, warnings };
}

// ---------- 607: ventas de bienes y servicios ----------

/** Un comprobante emitido a un cliente. Montos en centavos. */
export type SaleRecord = {
  buyer_id: string | null;
  ncf: string;
  modified_ncf: string | null;
  income_type: IncomeType;
  invoice_date: string;
  withholding_date: string | null;
  /** Sin impuestos. */
  amount_cents: number;
  itbis_cents: number;
  itbis_withheld_cents: number;
  isr_withheld_cents: number;
  selective_tax_cents: number;
  other_taxes_cents: number;
  tip_cents: number;
  payments: Payments;
};

export const FORMAT_607_COLUMNS = [
  "RNC/Cédula o Pasaporte",
  "Tipo Identificación",
  "Número Comprobante Fiscal",
  "Número Comprobante Fiscal Modificado",
  "Tipo de Ingreso",
  "Fecha Comprobante",
  "Fecha de Retención",
  "Monto Facturado",
  "ITBIS Facturado",
  "ITBIS Retenido por Terceros",
  "ITBIS Percibido",
  "Retención Renta por Terceros",
  "ISR Percibido",
  "Impuesto Selectivo al Consumo",
  "Otros Impuestos/Tasas",
  "Monto Propina Legal",
  "Efectivo",
  "Cheque/Transferencia/Depósito",
  "Tarjeta Débito/Crédito",
  "Venta a Crédito",
  "Bonos o Certificados de Regalo",
  "Permuta",
  "Otras Formas de Ventas",
] as const;

/** Total con impuestos: lo que deben sumar las formas de pago. */
export const saleTotal = (s: Omit<SaleRecord, "payments">) =>
  s.amount_cents + s.itbis_cents + s.selective_tax_cents + s.other_taxes_cents + s.tip_cents;

/** Consumo menor de RD$250,000: no va línea por línea sino en el resumen. */
export const isSmallConsumerSale = (s: SaleRecord) => parseNcf(s.ncf)?.type === "02" && saleTotal(s) < CONSUMER_INVOICE_THRESHOLD_CENTS;

/** Fila del 607, 23 columnas. Las dos percepciones no están habilitadas por la DGII y van en blanco. */
export function row607(s: SaleRecord): string[] {
  const ncf = parseNcf(s.ncf);
  if (!ncf || ncf.series !== "B") throw new Error(`El 607 solo lleva NCF de serie B: ${s.ncf}.`);
  if (paymentsTotal(s.payments) !== saleTotal(s)) throw new Error("Las formas de pago no suman el total de la factura con impuestos.");
  if ((s.itbis_withheld_cents > 0 || s.isr_withheld_cents > 0) && !s.withholding_date) throw new Error("Las retenciones necesitan la fecha de retención.");
  if (s.itbis_withheld_cents > s.itbis_cents) throw new Error("El ITBIS retenido no puede ser mayor que el facturado.");
  if (NOTE_TYPES.has(ncf.type) && !s.modified_ncf) throw new Error("La nota necesita el NCF que modifica.");
  if (!NOTE_TYPES.has(ncf.type) && !s.buyer_id) throw new Error("Falta el RNC o la cédula del cliente.");
  return [
    s.buyer_id ?? "",
    s.buyer_id ? idType(s.buyer_id) : "",
    s.ncf.toUpperCase(),
    modified(s.modified_ncf),
    s.income_type,
    dgiiDate(s.invoice_date),
    dgiiDate(s.withholding_date),
    money(s.amount_cents, "Monto facturado"),
    optional(s.itbis_cents, "ITBIS facturado"),
    optional(s.itbis_withheld_cents, "ITBIS retenido"),
    "",
    optional(s.isr_withheld_cents, "Retención de renta"),
    "",
    optional(s.selective_tax_cents, "Impuesto selectivo"),
    optional(s.other_taxes_cents, "Otros impuestos"),
    optional(s.tip_cents, "Propina legal"),
    ...PAYMENT_KEYS.map((k) => optional(s.payments[k], "Forma de pago")),
  ];
}

/** Resumen de las facturas de consumo menores de RD$250,000 del período, sin las anuladas. */
export type ConsumerSummary = {
  count: number;
  amount_cents: number;
  itbis_cents: number;
  selective_tax_cents: number;
  other_taxes_cents: number;
  tip_cents: number;
  total_cents: number;
  payments: Payments;
};

export function consumerSummary(sales: SaleRecord[]): ConsumerSummary {
  const out: ConsumerSummary = {
    count: 0,
    amount_cents: 0,
    itbis_cents: 0,
    selective_tax_cents: 0,
    other_taxes_cents: 0,
    tip_cents: 0,
    total_cents: 0,
    payments: { ...NO_PAYMENTS },
  };
  for (const s of sales.filter(isSmallConsumerSale)) {
    out.count += 1;
    out.amount_cents += s.amount_cents;
    out.itbis_cents += s.itbis_cents;
    out.selective_tax_cents += s.selective_tax_cents;
    out.other_taxes_cents += s.other_taxes_cents;
    out.tip_cents += s.tip_cents;
    out.total_cents += saleTotal(s);
    for (const k of PAYMENT_KEYS) out.payments[k] += s.payments[k];
  }
  return out;
}

export const SUMMARY_607_COLUMNS = [
  "Cantidad de NCF",
  "Total Monto Facturado",
  "Total ITBIS Facturado",
  "Total Impuesto Selectivo al Consumo",
  "Total Otros Impuestos/Tasas",
  "Total Monto Propina Legal",
  ...FORMAT_607_COLUMNS.slice(16),
] as const;

/** Registro agrupado del resumen, en el orden de SUMMARY_607_COLUMNS. */
export function summaryRow607(s: ConsumerSummary): string[] {
  return [
    String(s.count),
    ...[s.amount_cents, s.itbis_cents, s.selective_tax_cents, s.other_taxes_cents, s.tip_cents, ...PAYMENT_KEYS.map((k) => s.payments[k])].map((c) =>
      dgiiAmount(c),
    ),
  ];
}

export function export607(input: { rnc: string; period: string; mode: FiscalMode; sales: SaleRecord[] }): ExportResult & { consumer_summary: ConsumerSummary } {
  const { rnc, period, mode } = input;
  const sales = input.sales.filter((s) => parseNcf(s.ncf)?.series === "B");
  const detail = sales.filter((s) => !isSmallConsumerSale(s));
  const { rows, errors } = collect(detail, "607", row607);
  const warnings = idWarning(detail.map((s) => ({ ncf: s.ncf, id: s.buyer_id })));
  if (mode === "ELECTRONIC" && sales.length > 0) {
    warnings.push(`En este período hay ${sales.length} comprobante(s) de serie B. Si emitiste serie B antes de pasar a e-CF, infórmalos en este 607.`);
  }
  return {
    format: "607",
    period,
    file_name: exportFileName("607", rnc, period),
    required: mode !== "ELECTRONIC",
    columns: FORMAT_607_COLUMNS,
    rows,
    errors,
    warnings,
    consumer_summary: consumerSummary(sales),
  };
}

// ---------- 608: comprobantes anulados ----------

export type VoidRecord = { ncf: string; invoice_date: string; void_code: VoidCode };

export const FORMAT_608_COLUMNS = ["Número de Comprobante Fiscal", "Fecha de Comprobante", "Tipo de Anulación"] as const;

export function row608(v: VoidRecord): string[] {
  if (parseNcf(v.ncf)?.series !== "B") throw new Error(`El 608 solo lleva NCF de serie B: ${v.ncf}.`);
  if (!isVoidCode(v.void_code)) throw new Error("Motivo de anulación no válido (01 a 10).");
  return [v.ncf.toUpperCase(), dgiiDate(v.invoice_date), v.void_code];
}

export function export608(input: { rnc: string; period: string; voids: VoidRecord[] }): ExportResult {
  const { rows, errors } = collect(input.voids, "608", row608);
  return {
    format: "608",
    period: input.period,
    file_name: exportFileName("608", input.rnc, input.period),
    required: true,
    columns: FORMAT_608_COLUMNS,
    rows,
    errors,
    warnings: [],
  };
}
