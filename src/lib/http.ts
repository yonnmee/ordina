import "server-only";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // cae abajo
  }
  throw new HttpError(400, "La solicitud no trae datos válidos.");
}

export function text(value: unknown, field: string, { max, required = true }: { max: number; required?: boolean }) {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) {
    if (required) throw new HttpError(400, `Falta ${field}.`);
    return null;
  }
  if (typeof value !== "string") throw new HttpError(400, `${field} no es válido.`);
  const clean = value.trim();
  if (clean.length > max) throw new HttpError(400, `${field} es muy largo (máximo ${max} caracteres).`);
  return clean;
}

export function handleError(error: unknown, context = "api"): Response {
  if (error instanceof HttpError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  logServerError(context, error);
  return Response.json({ error: describeServerError(error) }, { status: 500 });
}

/**
 * Detalle del error para los logs de Vercel: code, errno, sqlState y sqlMessage de MySQL/TiDB,
 * más el SQL sin valores. Nunca imprime DATABASE_URL ni los parámetros de la consulta.
 */
export function errorDetails(error: unknown): Record<string, unknown> {
  const e = (error ?? {}) as {
    name?: string;
    message?: string;
    code?: string;
    errno?: number;
    sqlState?: string;
    sqlMessage?: string;
    sql?: string;
    fatal?: boolean;
    cause?: unknown;
  };
  const details: Record<string, unknown> = {
    name: e.name,
    code: e.code,
    errno: e.errno,
    sqlState: e.sqlState,
    sqlMessage: e.sqlMessage,
    message: redact(e.message),
  };
  if (typeof e.sql === "string") details.sql = redact(e.sql.replace(/\s+/g, " ").slice(0, 300));
  if (e.fatal) details.fatal = true;
  if (e.cause) details.cause = errorDetails(e.cause);
  for (const key of Object.keys(details)) if (details[key] === undefined) delete details[key];
  return details;
}

export function logServerError(context: string, error: unknown): void {
  console.error(`[ordina] ${context} falló`, JSON.stringify(errorDetails(error)));
  if (error instanceof Error && error.stack) console.error(redact(error.stack));
}

/** Quita usuario y contraseña si algún mensaje trae una dirección mysql://usuario:clave@host. */
function redact(value: string | undefined): string | undefined {
  return value?.replace(/(mysql:\/\/)[^@\s]*@/gi, "$1***@");
}

const CONNECTION_CODES = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "ETIMEDOUT",
  "ECONNRESET",
  "EAI_AGAIN",
  "PROTOCOL_CONNECTION_LOST",
  "HANDSHAKE_SSL_ERROR",
  "HANDSHAKE_NO_SSL_SUPPORT",
  "PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED",
]);

/** Mensaje claro, sin datos sensibles, para saber qué revisar en Vercel o en la base de datos. */
export function describeServerError(error: unknown): string {
  const e = error as { code?: string; errno?: number; message?: string };
  const code = e?.code ?? "";
  const message = e?.message ?? "";
  if (message.includes("DATABASE_URL")) return "Falta DATABASE_URL en las variables de Vercel.";
  if (message.includes("ADMIN_PASSWORD")) return "Falta ADMIN_PASSWORD en las variables de Vercel.";
  if (message.includes("ADMIN_SESSION_SECRET")) return "Falta ADMIN_SESSION_SECRET (mínimo 16 caracteres) en las variables de Vercel.";
  if (code === "ER_ACCESS_DENIED_ERROR" || code === "ER_DBACCESS_DENIED_ERROR") {
    return "La base de datos rechazó el usuario o la contraseña de DATABASE_URL.";
  }
  if (code === "ER_TABLEACCESS_DENIED_ERROR" || code === "ER_SPECIFIC_ACCESS_DENIED_ERROR") {
    return "El usuario de la base de datos no tiene permiso para crear o cambiar tablas. Dale permisos CREATE y ALTER, o corre db/migrations/002_categories.sql.";
  }
  if (code === "ER_BAD_DB_ERROR") return "La base de datos de DATABASE_URL no existe. Revisa el nombre al final de la dirección.";
  if (code === "ER_SECURE_TRANSPORT_REQUIRED" || /insecure transport|ssl|tls|certificate/i.test(message)) {
    return "La base de datos exige conexión segura (TLS). Revisa DATABASE_URL.";
  }
  if (CONNECTION_CODES.has(code)) return `No se pudo conectar a la base de datos (${code}). Revisa DATABASE_URL.`;
  if (code === "ER_NO_SUCH_TABLE" && /\b(orders|order_items|inventory_items|inventory_movements)\b/.test(message)) {
    return "Faltan las tablas de pedidos e inventario. Corre db/migrations/002_orders_inventory.sql en la base de datos.";
  }
  if (code === "ER_NO_SUCH_TABLE") return "Faltan tablas en la base de datos. Revisa que DATABASE_URL apunte a la base correcta.";
  if (e?.errno === 8200 || /unsupported modify column/i.test(message)) {
    return "TiDB no aceptó un cambio de tabla (errno 8200). Revisa los logs de Vercel.";
  }
  if (code.startsWith("ER_")) return `Error de la base de datos (${code}). Intenta de nuevo.`;
  // TiDB usa números propios (8xxx, 9xxx) que mysql2 no traduce a un code.
  if (typeof e?.errno === "number" && e.errno > 0) return `Error de la base de datos (errno ${e.errno}). Revisa los logs de Vercel.`;
  return "Error del servidor. Intenta de nuevo.";
}
