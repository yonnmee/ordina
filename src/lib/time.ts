export const BUSINESS_TZ = "America/Santo_Domingo";
// República Dominicana no usa horario de verano: siempre UTC−4.
export const BUSINESS_UTC_OFFSET = "-04:00";

/** Fecha de negocio de hoy (YYYY-MM-DD) en America/Santo_Domingo. */
export function businessDateToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function toDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

/** "3:45 p. m." en hora de Santo Domingo. */
export function formatTime(value: string | Date): string {
  return new Intl.DateTimeFormat("es-DO", {
    timeZone: BUSINESS_TZ,
    hour: "numeric",
    minute: "2-digit",
  }).format(toDate(value));
}

/** "20 dic 2026, 3:45 p. m." en hora de Santo Domingo. */
export function formatDateTime(value: string | Date): string {
  return new Intl.DateTimeFormat("es-DO", {
    timeZone: BUSINESS_TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(toDate(value));
}

/** "2026-12-20" → "dom 20 dic 2026" (la fecha de negocio no tiene hora). */
export function formatBusinessDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("es-DO", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function formatHour(hour: number): string {
  const suffix = hour < 12 ? "a. m." : "p. m.";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${suffix}`;
}
