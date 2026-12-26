// RNC y cédula: dígito verificador. Función pura; no consulta el padrón de la DGII.
import { onlyDigits } from "../dgii.ts";

const RNC_WEIGHTS = [7, 9, 8, 6, 5, 4, 3, 2];

/** RNC (9 dígitos), módulo 11: resto 0 → 2, resto 1 → 1, y en los demás 11 − resto. */
export function isValidRnc(value: string): boolean {
  if (!/^\d{9}$/.test(value) || /^0+$/.test(value)) return false;
  const rest = RNC_WEIGHTS.reduce((sum, w, i) => sum + w * Number(value[i]), 0) % 11;
  const check = rest === 0 ? 2 : rest === 1 ? 1 : 11 - rest;
  return check === Number(value[8]);
}

/** Cédula (11 dígitos), módulo 10 con pesos 1 y 2 alternados. */
export function isValidCedula(value: string): boolean {
  if (!/^\d{11}$/.test(value) || /^0+$/.test(value)) return false;
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const n = Number(value[i]) * (i % 2 === 0 ? 1 : 2);
    sum += n > 9 ? n - 9 : n;
  }
  return (10 - (sum % 10)) % 10 === Number(value[10]);
}

export type TaxId = { id: string; type: 1 | 2 };

/**
 * Limpia y valida un RNC (tipo 1) o una cédula (tipo 2). Devuelve null si el largo o el dígito verificador no cuadran.
 * Hay números reales, muy pocos, que no cumplen el dígito verificador: `trusted` acepta el que un administrador
 * ya comprobó en la consulta de la DGII (fiscal_customers.verified_manually).
 */
export function parseTaxId(value: string, { trusted = false } = {}): TaxId | null {
  if (!/^[\d\s.-]+$/.test(value.trim())) return null;
  const id = onlyDigits(value);
  if (id.length === 9 && (trusted || isValidRnc(id))) return { id, type: 1 };
  if (id.length === 11 && (trusted || isValidCedula(id))) return { id, type: 2 };
  return null;
}

/** "131880738" → "1-31-88073-8"; "00100000009" → "001-0000000-9". */
export function formatTaxId(id: string): string {
  if (id.length === 9) return `${id[0]}-${id.slice(1, 3)}-${id.slice(3, 8)}-${id[8]}`;
  if (id.length === 11) return `${id.slice(0, 3)}-${id.slice(3, 10)}-${id[10]}`;
  return id;
}
