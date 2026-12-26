// Impuestos de República Dominicana (DGII): catálogos oficiales y conversiones de montos, fechas y NCF.
// Funciones puras. Los archivos 606, 607 y 608 están en fiscal/dgiiTxtExporter.ts y los XML en fiscal/ecfXmlBuilder.ts.
// Fuentes y lo que falta por verificar: docs/impuestos-dgii.md.

/** Serie del comprobante: B = NCF en papel o impreso (11 posiciones), E = e-NCF electrónico (13 posiciones). */
export type NcfSeries = "B" | "E";

/** Tipos de e-CF (Formato e-CF v1.0 de la DGII). */
export const ECF_TYPES = {
  "31": "Factura de Crédito Fiscal Electrónica",
  "32": "Factura de Consumo Electrónica",
  "33": "Nota de Débito Electrónica",
  "34": "Nota de Crédito Electrónica",
  "41": "Compras Electrónico",
  "43": "Gastos Menores Electrónico",
  "44": "Regímenes Especiales Electrónico",
  "45": "Gubernamental Electrónico",
  "46": "Comprobante de Exportaciones Electrónico",
  "47": "Comprobante para Pagos al Exterior Electrónico",
} as const;
export type EcfType = keyof typeof ECF_TYPES;

/** Tipo de identificación (606: 1 y 2; 607: 1, 2 y 3). */
export const ID_TYPES = { 1: "RNC", 2: "Cédula", 3: "Pasaporte o ID tributaria" } as const;
export type IdType = keyof typeof ID_TYPES;

/** 606, columna 3: Tipo de Bienes y Servicios Comprados. */
export const PURCHASE_TYPES = {
  1: "Gastos de personal",
  2: "Gastos por trabajos, suministros y servicios",
  3: "Arrendamientos",
  4: "Gastos de activos fijos",
  5: "Gastos de representación",
  6: "Otras deducciones admitidas",
  7: "Gastos financieros",
  8: "Gastos extraordinarios",
  9: "Compras y gastos que formarán parte del costo de venta",
  10: "Adquisiciones de activos",
  11: "Gastos de seguros",
} as const;
export type PurchaseType = keyof typeof PURCHASE_TYPES;

/** 606, columna 23: Forma de Pago. */
export const PURCHASE_PAYMENT_FORMS = {
  1: "Efectivo",
  2: "Cheques/Transferencias/Depósito",
  3: "Tarjeta crédito/débito",
  4: "Compra a crédito",
  5: "Permuta",
  6: "Notas de crédito",
  7: "Mixto",
} as const;
export type PurchasePaymentForm = keyof typeof PURCHASE_PAYMENT_FORMS;

/** 606, columna 17: Tipo de Retención en ISR. */
export const ISR_RETENTION_TYPES = {
  1: "Alquileres",
  2: "Honorarios por servicios",
  3: "Otras rentas",
  4: "Otras rentas (rentas presuntas)",
  5: "Intereses pagados a personas jurídicas residentes",
  6: "Intereses pagados a personas físicas residentes",
  7: "Retención por proveedores del Estado",
  8: "Juegos telefónicos",
  9: "Retenciones subsector de ganadería de carne bovina",
} as const;
export type IsrRetentionType = keyof typeof ISR_RETENTION_TYPES;

/** 607 columna 5 y e-CF TipoIngresos. */
export const INCOME_TYPES = {
  "01": "Ingresos por operaciones (no financieros)",
  "02": "Ingresos financieros",
  "03": "Ingresos extraordinarios",
  "04": "Ingresos por arrendamientos",
  "05": "Ingresos por venta de activo depreciable",
  "06": "Otros ingresos",
} as const;
export type IncomeType = keyof typeof INCOME_TYPES;

/** e-CF IndicadorFacturacion de cada línea. */
export const BILLING_INDICATORS = {
  0: "No facturable",
  1: "ITBIS tasa 1 (18 %)",
  2: "ITBIS tasa 2 (16 %)",
  3: "ITBIS tasa 3 (0 %)",
  4: "Exento",
} as const;
export type BillingIndicator = keyof typeof BILLING_INDICATORS;

/** Tasa de ITBIS de cada indicador (null: no lleva ITBIS). */
export const ITBIS_RATE: Record<BillingIndicator, number | null> = { 0: null, 1: 18, 2: 16, 3: 0, 4: null };

/** e-CF TipoPago. */
export const ECF_PAYMENT_TERMS = { 1: "Contado", 2: "Crédito", 3: "Gratuito" } as const;

/** e-CF FormaPago (en la tabla de formas de pago del e-CF). */
export const ECF_PAYMENT_FORMS = {
  1: "Efectivo",
  2: "Cheque/Transferencia/Depósito",
  3: "Tarjeta débito/crédito",
  4: "Venta a crédito",
  5: "Bonos o certificados de regalo",
  6: "Permuta",
  7: "Nota de crédito",
  8: "Otras formas de pago",
} as const;
export type EcfPaymentForm = keyof typeof ECF_PAYMENT_FORMS;

/**
 * Facturas de consumo de este monto o más (en centavos) se reportan una por una; las menores van consolidadas
 * (607: Norma General 10-18) o, si son electrónicas, como Resumen de Factura de Consumo (RFCE).
 */
export const CONSUMER_INVOICE_THRESHOLD_CENTS = 250_000_00;

// ---------- Validaciones de formato ----------

/** Solo dígitos: "1-31-23456-7" → "131234567". */
export function onlyDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Tipo de identificación según el largo: 9 dígitos = RNC, 11 = cédula. Solo revisa el formato,
 * no el dígito verificador ni que exista en el registro de la DGII.
 */
export function idTypeOf(value: string): 1 | 2 | null {
  const digits = onlyDigits(value);
  if (digits.length === 9) return 1;
  if (digits.length === 11) return 2;
  return null;
}

const NCF_B = /^B(0[1-4]|1[1-7])\d{8}$/;
const NCF_E = /^E(3[1-4]|41|4[3-7])\d{10}$/;

/** Revisa la forma de un NCF (B + tipo + 8 dígitos) o e-NCF (E + tipo + 10 dígitos). No consulta a la DGII. */
export function parseNcf(value: string): { series: NcfSeries; type: string; sequence: number } | null {
  const ncf = value.trim().toUpperCase();
  if (NCF_E.test(ncf)) return { series: "E", type: ncf.slice(1, 3), sequence: Number(ncf.slice(3)) };
  if (NCF_B.test(ncf)) return { series: "B", type: ncf.slice(1, 3), sequence: Number(ncf.slice(3)) };
  return null;
}

// ---------- Montos y fechas para los formatos ----------

/** 125075 → "1250.75" (los formatos aceptan decimales con punto, sin separador de miles). */
export function dgiiAmount(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** "2026-12-26" → "20261226". */
export function dgiiDate(isoDate: string | null): string {
  if (!isoDate) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) throw new Error("Fecha no válida.");
  return `${m[1]}${m[2]}${m[3]}`;
}

/** "2026-12-26" → "202612" (período AAAAMM). */
export function dgiiPeriod(isoDate: string): string {
  return dgiiDate(isoDate).slice(0, 6);
}

/**
 * Separa el ITBIS de un precio que ya lo incluye (así cobra hoy VENTA).
 * splitItbis(11800, 18) → { base_cents: 10000, itbis_cents: 1800 }.
 */
export function splitItbis(totalCents: number, ratePercent: number | null): { base_cents: number; itbis_cents: number } {
  if (!ratePercent) return { base_cents: totalCents, itbis_cents: 0 };
  const base = Math.round((totalCents * 100) / (100 + ratePercent));
  return { base_cents: base, itbis_cents: totalCents - base };
}

