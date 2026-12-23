// Montos en centavos (enteros). Nunca se multiplican decimales flotantes.

const RD_PATTERN = /^(\d{1,9})(?:\.(\d{0,2}))?$/;

/**
 * Convierte lo que se escribe en RD$ a centavos a partir del texto.
 * "75" → 7500, "75.5" → 7550, "1,250.75" → 125075.
 * Devuelve null si el texto no es un monto válido o tiene más de 2 decimales.
 */
export function parseRdToCents(input: string): number | null {
  const text = input.trim().replace(/^[^\d.,-]+/, "").replace(/,/g, "");
  if (text === "") return null;
  const match = RD_PATTERN.exec(text.startsWith(".") ? `0${text}` : text);
  if (!match) return null;
  const whole = Number(match[1]);
  const decimals = (match[2] ?? "").padEnd(2, "0");
  const cents = whole * 100 + Number(decimals);
  return Number.isSafeInteger(cents) ? cents : null;
}

// Separador de miles con coma y decimales con punto, como se usa en RD.
const groupFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export const DEFAULT_CURRENCY_SYMBOL = "RD$";

// Símbolo de moneda del negocio con sesión. Solo se cambia en el navegador (un servidor atiende a varios negocios
// a la vez): el código de servidor siempre pasa el símbolo del negocio como segundo argumento de formatRD.
let currencySymbol = DEFAULT_CURRENCY_SYMBOL;

export function setCurrencySymbol(symbol: string | null | undefined): void {
  if (typeof window === "undefined") return;
  currencySymbol = symbol?.trim() || DEFAULT_CURRENCY_SYMBOL;
}

export function getCurrencySymbol(): string {
  return currencySymbol;
}

/** 7550 → "RD$ 75.50" (o con el símbolo del negocio: "US$ 75.50") */
export function formatRD(cents: number, symbol: string = currencySymbol): string {
  const sign = cents < 0 ? "−" : "";
  const abs = Math.abs(cents);
  const whole = Math.trunc(abs / 100);
  const rest = abs % 100;
  return `${sign}${symbol} ${groupFormatter.format(whole)}.${String(rest).padStart(2, "0")}`;
}

/** Monto sin prefijo, para CSV y textos: 7550 → "75.50" */
export function centsToPlain(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Sobrante, faltante o cuadra, sin depender del color. */
export function describeDifference(cents: number): string {
  if (cents > 0) return `+ Sobrante ${formatRD(cents)}`;
  if (cents < 0) return `− Faltante ${formatRD(-cents)}`;
  return "Cuadra";
}

export function isCents(value: unknown, { allowZero = true } = {}): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    (allowZero ? value >= 0 : value > 0) &&
    value <= 2_000_000_000
  );
}
