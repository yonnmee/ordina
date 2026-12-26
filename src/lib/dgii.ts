// Impuestos de República Dominicana (DGII): catálogos y filas de los formatos 606 y 607, y datos del e-CF.
// Solo estructura y cálculos puros: no se conecta con la DGII ni envía nada.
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

/** Arma el e-NCF: formatEncf("32", 15) → "E320000000015". */
export function formatEncf(type: EcfType, sequence: number): string {
  if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > 9_999_999_999) throw new Error("Secuencia fuera de rango.");
  return `E${type}${String(sequence).padStart(10, "0")}`;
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

/** Tipo de e-CF para una venta: crédito fiscal si el comprador da RNC o cédula, si no, consumo. */
export function saleEcfType(buyerId: string | null | undefined): "31" | "32" {
  return buyerId && idTypeOf(buyerId) ? "31" : "32";
}

/** Una factura de consumo electrónica menor al umbral va en el Resumen (RFCE), no completa. */
export function goesInConsumerSummary(type: EcfType, totalCents: number): boolean {
  return type === "32" && totalCents < CONSUMER_INVOICE_THRESHOLD_CENTS;
}

// ---------- Registros ----------

/** Un comprobante recibido de un proveedor (una fila del 606). Montos en centavos. */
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

/** Las 23 columnas del 606 en orden (instructivo de la DGII, Norma General 07-2018). */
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

/** Fila del 606. "ITBIS por Adelantar" = facturado − llevado al costo; las percepciones aún no están habilitadas. */
export function row606(p: PurchaseRecord): string[] {
  const id = onlyDigits(p.supplier_id);
  const idType = idTypeOf(id);
  if (!idType) throw new Error("El RNC o la cédula del proveedor no tiene 9 u 11 dígitos.");
  if (!parseNcf(p.ncf)) throw new Error(`NCF no válido: ${p.ncf}`);
  if (p.itbis_withheld_cents > 0 && !p.payment_date) throw new Error("El ITBIS retenido necesita la fecha de pago.");
  if (p.isr_withheld_cents > 0 && (!p.payment_date || !p.isr_retention_type)) {
    throw new Error("La retención de ISR necesita la fecha de pago y el tipo de retención.");
  }
  return [
    id,
    String(idType),
    String(p.purchase_type).padStart(2, "0"),
    p.ncf.toUpperCase(),
    p.modified_ncf?.toUpperCase() ?? "",
    dgiiDate(p.invoice_date),
    dgiiDate(p.payment_date),
    dgiiAmount(p.services_cents),
    dgiiAmount(p.goods_cents),
    dgiiAmount(p.services_cents + p.goods_cents),
    dgiiAmount(p.itbis_cents),
    p.itbis_withheld_cents ? dgiiAmount(p.itbis_withheld_cents) : "",
    p.itbis_proportional_cents ? dgiiAmount(p.itbis_proportional_cents) : "",
    p.itbis_to_cost_cents ? dgiiAmount(p.itbis_to_cost_cents) : "",
    dgiiAmount(p.itbis_cents - p.itbis_to_cost_cents),
    "",
    p.isr_retention_type ? String(p.isr_retention_type).padStart(2, "0") : "",
    p.isr_withheld_cents ? dgiiAmount(p.isr_withheld_cents) : "",
    "",
    p.selective_tax_cents ? dgiiAmount(p.selective_tax_cents) : "",
    p.other_taxes_cents ? dgiiAmount(p.other_taxes_cents) : "",
    p.tip_cents ? dgiiAmount(p.tip_cents) : "",
    String(p.payment_form).padStart(2, "0"),
  ];
}

/** Un comprobante emitido a un cliente (una fila del 607). Montos en centavos. */
export type SaleRecord = {
  buyer_id: string | null;
  buyer_id_type: IdType | null;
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
  cash_cents: number;
  transfer_cents: number;
  card_cents: number;
  credit_cents: number;
  gift_cents: number;
  barter_cents: number;
  other_forms_cents: number;
};

/** Las 23 columnas del 607 en orden (instructivo de la DGII, Normas Generales 07-2018 y 05-2019). */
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

/** Total de la factura con impuestos: lo que deben sumar las formas de pago del 607. */
export function saleRecordTotal(s: SaleRecord): number {
  return s.amount_cents + s.itbis_cents + s.selective_tax_cents + s.other_taxes_cents + s.tip_cents;
}

/**
 * ¿Esta venta va una por una en el 607? Las facturas de consumo (B02) menores a RD$250,000 van en el resumen
 * consolidado. Los e-CF del emisor electrónico no van en el 607 (los recibe la DGII al emitirse).
 */
export function goesIn607(s: Pick<SaleRecord, "ncf" | "amount_cents" | "itbis_cents" | "selective_tax_cents" | "other_taxes_cents" | "tip_cents">): boolean {
  const ncf = parseNcf(s.ncf);
  if (!ncf || ncf.series === "E") return false;
  if (ncf.type === "02") return saleRecordTotal(s as SaleRecord) >= CONSUMER_INVOICE_THRESHOLD_CENTS;
  return true;
}

/** Fila del 607. Las percepciones aún no están habilitadas y van vacías. */
export function row607(s: SaleRecord): string[] {
  if (!parseNcf(s.ncf)) throw new Error(`NCF no válido: ${s.ncf}`);
  const paid = s.cash_cents + s.transfer_cents + s.card_cents + s.credit_cents + s.gift_cents + s.barter_cents + s.other_forms_cents;
  if (paid !== saleRecordTotal(s)) throw new Error("Las formas de venta deben sumar el total de la factura con impuestos.");
  if ((s.itbis_withheld_cents > 0 || s.isr_withheld_cents > 0) && !s.withholding_date) {
    throw new Error("Las retenciones necesitan la fecha de retención.");
  }
  const money = (cents: number) => (cents ? dgiiAmount(cents) : "");
  return [
    s.buyer_id ? (s.buyer_id_type === 3 ? s.buyer_id.trim() : onlyDigits(s.buyer_id)) : "",
    s.buyer_id_type ? String(s.buyer_id_type) : "",
    s.ncf.toUpperCase(),
    s.modified_ncf?.toUpperCase() ?? "",
    s.income_type,
    dgiiDate(s.invoice_date),
    dgiiDate(s.withholding_date),
    dgiiAmount(s.amount_cents),
    dgiiAmount(s.itbis_cents),
    money(s.itbis_withheld_cents),
    "",
    money(s.isr_withheld_cents),
    "",
    money(s.selective_tax_cents),
    money(s.other_taxes_cents),
    money(s.tip_cents),
    money(s.cash_cents),
    money(s.transfer_cents),
    money(s.card_cents),
    money(s.credit_cents),
    money(s.gift_cents),
    money(s.barter_cents),
    money(s.other_forms_cents),
  ];
}
