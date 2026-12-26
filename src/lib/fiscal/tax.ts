// Cálculo de ITBIS por línea y por tasa, en centavos enteros. Funciones puras.
import { ITBIS_RATE, splitItbis } from "../dgii.ts";

/** IndicadorFacturacion: 1 = 18 %, 2 = 16 %, 3 = tasa 0 %, 4 = exento. */
export type Indicator = 1 | 2 | 3 | 4;
export const isIndicator = (value: unknown): value is Indicator => value === 1 || value === 2 || value === 3 || value === 4;

export type LineInput = {
  item_name: string;
  is_service: boolean;
  billing_indicator: Indicator;
  /** Hasta 2 decimales. */
  quantity: number;
  unit_price_cents: number;
  discount_cents: number;
};
export type TaxedLine = LineInput & {
  /** cantidad × precio − descuento, tal como se cobró (con ITBIS si el precio lo incluye). */
  amount_cents: number;
  base_cents: number;
  itbis_cents: number;
};
export type TaxTotals = {
  taxed18_cents: number;
  taxed16_cents: number;
  taxed0_cents: number;
  exempt_cents: number;
  itbis18_cents: number;
  itbis16_cents: number;
  discount_cents: number;
  total_cents: number;
};

/** Reparte un monto según pesos, sin perder centavos (los sobrantes van a los restos más grandes). */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) {
    if (total !== 0) throw new Error("No hay líneas para repartir el monto.");
    return weights.map(() => 0);
  }
  // BigInt: total × peso puede pasar de 2^53 en facturas de millones.
  const shares = weights.map((w) => (BigInt(total) * BigInt(w)) / BigInt(sum));
  const rests = weights.map((w, i) => ({ i, rest: (BigInt(total) * BigInt(w)) % BigInt(sum) }));
  let left = total - Number(shares.reduce((a, b) => a + b, BigInt(0)));
  rests.sort((a, b) => (a.rest === b.rest ? a.i - b.i : a.rest > b.rest ? -1 : 1));
  const out = shares.map(Number);
  for (const { i } of rests) {
    if (left <= 0) break;
    out[i] += 1;
    left -= 1;
  }
  return out;
}

export function lineGross(line: Pick<LineInput, "quantity" | "unit_price_cents">): number {
  return Math.round((Math.round(line.quantity * 100) * line.unit_price_cents) / 100);
}

/**
 * Totales por tasa y desglose por línea. El ITBIS se calcula sobre la suma de cada tasa (como el e-CF) y se reparte
 * entre las líneas, así las líneas siempre suman el total.
 */
export function computeTax(input: LineInput[], pricesIncludeItbis: boolean): { lines: TaxedLine[]; totals: TaxTotals } {
  const lines: TaxedLine[] = input.map((l) => {
    const amount = lineGross(l) - l.discount_cents;
    if (l.discount_cents < 0 || amount < 0) throw new Error("El descuento es mayor que el monto de la línea.");
    return { ...l, amount_cents: amount, base_cents: amount, itbis_cents: 0 };
  });
  const totals: TaxTotals = {
    taxed18_cents: 0,
    taxed16_cents: 0,
    taxed0_cents: 0,
    exempt_cents: 0,
    itbis18_cents: 0,
    itbis16_cents: 0,
    discount_cents: input.reduce((sum, l) => sum + l.discount_cents, 0),
    total_cents: 0,
  };
  for (const indicator of [1, 2, 3, 4] as const) {
    const group = lines.filter((l) => l.billing_indicator === indicator);
    const amount = group.reduce((sum, l) => sum + l.amount_cents, 0);
    if (amount === 0) continue;
    const rate = ITBIS_RATE[indicator] ?? 0;
    const itbis = pricesIncludeItbis ? splitItbis(amount, rate).itbis_cents : Math.round((amount * rate) / 100);
    const shares = allocate(itbis, group.map((l) => l.amount_cents));
    group.forEach((l, i) => {
      l.itbis_cents = shares[i];
      if (pricesIncludeItbis) l.base_cents = l.amount_cents - shares[i];
    });
    const base = pricesIncludeItbis ? amount - itbis : amount;
    if (indicator === 1) [totals.taxed18_cents, totals.itbis18_cents] = [base, itbis];
    else if (indicator === 2) [totals.taxed16_cents, totals.itbis16_cents] = [base, itbis];
    else if (indicator === 3) totals.taxed0_cents = base;
    else totals.exempt_cents = base;
    totals.total_cents += base + itbis;
  }
  return { lines, totals };
}

/** Precio sin ITBIS para un cliente exento (régimen especial): RD$118 gravado al 18 % → RD$100. */
export function exemptUnitPrice(unitPriceCents: number, indicator: Indicator): number {
  return splitItbis(unitPriceCents, ITBIS_RATE[indicator]).base_cents;
}
