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

export function handleError(error: unknown): Response {
  if (error instanceof HttpError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error(error);
  return Response.json({ error: "Error del servidor. Intenta de nuevo." }, { status: 500 });
}
