// Tipos de comprobante y catálogos que comparten el NCF tradicional (serie B) y el e-CF (serie E).
// Sin dependencias del servidor: también los usan las pantallas.

export const FISCAL_MODES = ["TRADITIONAL", "ELECTRONIC"] as const;
export type FiscalMode = (typeof FISCAL_MODES)[number];
export type NcfSeries = "B" | "E";
export const DGII_ENVIRONMENTS = ["TesteCF", "CerteCF", "Prod"] as const;
export type DgiiEnvironment = (typeof DGII_ENVIRONMENTS)[number];

export const RECEIPT_KINDS = {
  CREDITO_FISCAL: { B: "01", E: "31", label: "Factura de Crédito Fiscal" },
  CONSUMO: { B: "02", E: "32", label: "Factura de Consumo" },
  NOTA_DEBITO: { B: "03", E: "33", label: "Nota de Débito" },
  NOTA_CREDITO: { B: "04", E: "34", label: "Nota de Crédito" },
  COMPRAS: { B: "11", E: "41", label: "Comprobante de Compras" },
  GASTOS_MENORES: { B: "13", E: "43", label: "Gastos Menores" },
  REGIMENES_ESPECIALES: { B: "14", E: "44", label: "Regímenes Especiales" },
  GUBERNAMENTAL: { B: "15", E: "45", label: "Comprobante Gubernamental" },
} as const;
export type ReceiptKind = keyof typeof RECEIPT_KINDS;
export const KINDS = Object.keys(RECEIPT_KINDS) as ReceiptKind[];

/** Comprobantes que se dan a un cliente al vender. */
export const SALE_KINDS = ["CONSUMO", "CREDITO_FISCAL", "REGIMENES_ESPECIALES", "GUBERNAMENTAL"] as const;
export type SaleKind = (typeof SALE_KINDS)[number];
export const isSaleKind = (value: unknown): value is SaleKind => SALE_KINDS.includes(value as SaleKind);
/** Comprobantes que el negocio se emite a sí mismo para sustentar una compra o un gasto. */
export const PURCHASE_KINDS = ["COMPRAS", "GASTOS_MENORES"] as const;
export type PurchaseKind = (typeof PURCHASE_KINDS)[number];
export const isPurchaseKind = (value: unknown): value is PurchaseKind => PURCHASE_KINDS.includes(value as PurchaseKind);

/** "B", "01" → CREDITO_FISCAL. null si Ordina no maneja ese tipo. */
export function kindOf(series: NcfSeries, docType: string): ReceiptKind | null {
  return KINDS.find((k) => RECEIPT_KINDS[k][series] === docType) ?? null;
}

/** Consumo y notas de crédito no llevan fecha de vencimiento de secuencia; los demás sí. */
export function needsExpiry(kind: ReceiptKind): boolean {
  return kind !== "CONSUMO" && kind !== "NOTA_CREDITO";
}

/** B + tipo + 8 dígitos, o E + tipo + 10 dígitos. */
export function formatNcf(series: NcfSeries, docType: string, number: number): string {
  const digits = series === "B" ? 8 : 10;
  if (!Number.isSafeInteger(number) || number < 1 || number >= 10 ** digits) throw new Error("Secuencia fuera de rango.");
  return `${series}${docType}${String(number).padStart(digits, "0")}`;
}

/** 608: motivo de anulación (instructivo de la DGII, códigos 1 a 10). */
export const VOID_CODES = {
  "01": "Deterioro de factura preimpresa",
  "02": "Errores de impresión (factura preimpresa)",
  "03": "Impresión defectuosa",
  "04": "Corrección de la información",
  "05": "Cambio de productos",
  "06": "Devolución de productos",
  "07": "Omisión de productos",
  "08": "Errores en secuencia de NCF",
  "09": "Por cese de operaciones",
  "10": "Pérdida o hurto de talonarios",
} as const;
export type VoidCode = keyof typeof VOID_CODES;
export const isVoidCode = (value: unknown): value is VoidCode => typeof value === "string" && Object.hasOwn(VOID_CODES, value);

/** e-CF CodigoModificacion. */
export const MODIFICATION = { VOIDS: 1, FIXES_TEXT: 2, FIXES_AMOUNT: 3, REPLACES_CONTINGENCY: 4 } as const;

export const CUSTOMER_TYPES = {
  CONTRIBUYENTE: { label: "Contribuyente (crédito fiscal)", kind: "CREDITO_FISCAL" },
  CONSUMIDOR: { label: "Consumidor final", kind: "CONSUMO" },
  REGIMEN_ESPECIAL: { label: "Régimen especial", kind: "REGIMENES_ESPECIALES" },
  GUBERNAMENTAL: { label: "Gubernamental", kind: "GUBERNAMENTAL" },
} as const satisfies Record<string, { label: string; kind: SaleKind }>;
export type CustomerType = keyof typeof CUSTOMER_TYPES;

/** Las siete formas de pago del 607 y del Anexo A del IT-1, en ese orden. */
export const PAYMENT_KEYS = ["cash", "transfer", "card", "credit", "gift", "barter", "other_forms"] as const;
export type PaymentKey = (typeof PAYMENT_KEYS)[number];
export type Payments = Record<PaymentKey, number>;
export const PAYMENT_LABELS: Record<PaymentKey, string> = {
  cash: "Efectivo",
  transfer: "Cheque/Transferencia/Depósito",
  card: "Tarjeta de débito/crédito",
  credit: "Venta a crédito",
  gift: "Bonos o certificados de regalo",
  barter: "Permuta",
  other_forms: "Otras formas de venta",
};
export const NO_PAYMENTS: Payments = { cash: 0, transfer: 0, card: 0, credit: 0, gift: 0, barter: 0, other_forms: 0 };
export const paymentsTotal = (p: Payments) => PAYMENT_KEYS.reduce((sum, k) => sum + p[k], 0);

export type DgiiStatus = "NOT_APPLICABLE" | "PENDING" | "SENDING" | "SENT" | "ACCEPTED" | "CONDITIONAL" | "REJECTED";
export const DGII_STATUS_LABEL: Record<DgiiStatus, string> = {
  NOT_APPLICABLE: "No se envía",
  PENDING: "Por enviar",
  SENDING: "Enviando",
  SENT: "En proceso",
  ACCEPTED: "Aceptado",
  CONDITIONAL: "Aceptado condicional",
  REJECTED: "Rechazado",
};
