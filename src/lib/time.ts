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

/** Hora del día (0–23) en Santo Domingo. */
export function businessHour(value: string | Date): number {
  return new Date(toDate(value).getTime() - 4 * 3_600_000).getUTCHours();
}

/** Saludo según la hora de Santo Domingo: días de 5 a 11, tardes de 12 a 18 y noches el resto. */
export function greeting(now: Date = new Date()): string {
  const hour = businessHour(now);
  if (hour >= 5 && hour < 12) return "Buenos días";
  return hour >= 12 && hour < 19 ? "Buenas tardes" : "Buenas noches";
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

/** "24/12/2026 10:00" (DD/MM/AAAA, 24 horas) en hora de Santo Domingo. */
export function formatDateTimeShort(value: string | Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BUSINESS_TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(toDate(value));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}`;
}

/** Máximo de días que acepta un rango de fechas en REPORTE. */
export const MAX_RANGE_DAYS = 366;

/** true si es una fecha real "YYYY-MM-DD" (rechaza 2026-02-30 y años a medio escribir como 0002). */
export function isBusinessDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Mensaje de error de un rango "Desde – Hasta", o null si es válido. */
export function dateRangeError(from: string | null, to: string | null): string | null {
  if (!isBusinessDate(from) || !isBusinessDate(to)) return "Elige una fecha en Desde y otra en Hasta.";
  if (from > to) return "La fecha Desde no puede ser después de la fecha Hasta.";
  if ((Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 > MAX_RANGE_DAYS) return "El rango puede ser de un año como máximo.";
  return null;
}

/** Todas las fechas de un rango, con los dos extremos incluidos. */
export function datesInRange(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) dates.push(new Date(t).toISOString().slice(0, 10));
  return dates;
}

/** "2026-12-20" → "20 dic". */
export function formatShortDate(date: string): string {
  return new Intl.DateTimeFormat("es-DO", { timeZone: "UTC", day: "numeric", month: "short" }).format(new Date(`${date}T00:00:00Z`));
}

/** "dom, 20 dic 2026", o "dom, 20 dic 2026 al lun, 21 dic 2026". */
export function formatDateRange(from: string, to: string): string {
  return from === to ? formatBusinessDate(from) : `${formatBusinessDate(from)} al ${formatBusinessDate(to)}`;
}
