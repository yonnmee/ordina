// Cantidades de inventario (DECIMAL(10,2)) en centésimas enteras, para no sumar decimales flotantes.

const QTY_PATTERN = /^(\d{1,8})(?:\.(\d{0,2}))?$/;

/** Máximo que se acepta en un solo movimiento o conteo. */
export const MAX_QTY_HUNDREDTHS = 100_000_000; // 1,000,000.00

/**
 * "12" → 1200, "2.5" → 250, "0.75" → 75. Acepta coma decimal ("2,5").
 * Devuelve null si no es un número positivo o cero con máximo 2 decimales.
 */
export function parseQty(input: string | number): number | null {
  const text = String(input).trim().replace(",", ".");
  if (text === "") return null;
  const match = QTY_PATTERN.exec(text.startsWith(".") ? `0${text}` : text);
  if (!match) return null;
  const value = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(value) && value <= MAX_QTY_HUNDREDTHS ? value : null;
}

/** Valor DECIMAL que llega de MySQL ("12.50", "-3.00") → centésimas. */
export function decimalToHundredths(value: unknown): number {
  if (value === null || value === undefined) return 0;
  const text = String(value).trim();
  const negative = text.startsWith("-");
  const [whole, frac = ""] = text.replace(/^[-+]/, "").split(".");
  const n = Number(whole || "0") * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
  return negative ? -n : n;
}

/** Centésimas → texto para guardar en DECIMAL: 1250 → "12.50", -300 → "-3.00". */
export function hundredthsToDecimal(value: number): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

const qtyFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

/** Centésimas → texto para mostrar: 1250 → "12.5", 120000 → "1,200". */
export function formatQty(value: number): string {
  return qtyFormatter.format(value / 100);
}
