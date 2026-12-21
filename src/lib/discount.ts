// Descuentos en el cobro (VENTA). Se aplican sobre el total de la venta, en porcentaje entero.
// Hasta FREE_DISCOUNT_PERCENT lo puede dar cualquiera; más de eso pide la contraseña de admin;
// nunca más de MAX_DISCOUNT_PERCENT.

export const FREE_DISCOUNT_PERCENT = 5;
export const MAX_DISCOUNT_PERCENT = 10;

/** Opciones del selector: 0 (sin descuento) a MAX_DISCOUNT_PERCENT. */
export const DISCOUNT_OPTIONS = Array.from({ length: MAX_DISCOUNT_PERCENT + 1 }, (_, i) => i);

export function isValidDiscountPercent(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= MAX_DISCOUNT_PERCENT;
}

/** ¿Este porcentaje necesita la autorización del admin? */
export function discountNeedsAuthorization(percent: number): boolean {
  return percent > FREE_DISCOUNT_PERCENT;
}

/**
 * Monto del descuento en centavos, redondeado al centavo más cercano (solo enteros).
 * 12_345 centavos al 5 % → 617 (6.1725 → 6.17).
 */
export function discountCents(subtotalCents: number, percent: number): number {
  if (subtotalCents <= 0 || percent <= 0) return 0;
  return Math.floor((subtotalCents * percent + 50) / 100);
}
