import "server-only";
import { createSign } from "node:crypto";
import { HttpError, logServerError } from "./http";
import type { VisionPage } from "./ocr-text";

/**
 * Texto de una foto o un PDF con Google Cloud Vision (DOCUMENT_TEXT_DETECTION, REST).
 * GOOGLE_VISION_CREDENTIALS: el archivo JSON de la cuenta de servicio, en base64 (lo pone scripts/conectar-vision.sh).
 * Se usa cuenta de servicio y no API key porque Google no acepta API keys para leer PDF (files:annotate).
 */
const PDF_MAX_PAGES = 5; // límite de Google por solicitud

type Credentials = { client_email: string; private_key: string };

let cached: { source: string; value: Credentials | null } | null = null;
function credentials(): Credentials | null {
  const source = (process.env.GOOGLE_VISION_CREDENTIALS ?? "").trim();
  if (cached?.source === source) return cached.value;
  let value: Credentials | null = null;
  if (source) {
    try {
      const json = JSON.parse(source.startsWith("{") ? source : Buffer.from(source, "base64").toString("utf8")) as Partial<Credentials>;
      if (json.client_email && json.private_key) value = { client_email: json.client_email, private_key: json.private_key };
    } catch {
      // cae abajo
    }
    if (!value) logServerError("vision: credencial", new Error("GOOGLE_VISION_CREDENTIALS no es el JSON de una cuenta de servicio"));
  }
  cached = { source, value };
  return value;
}

export function isVisionConfigured(): boolean {
  return credentials() !== null;
}

let token: { value: string; email: string; expires: number } | null = null;
async function accessToken(c: Credentials): Promise<string> {
  if (token && token.email === c.client_email && token.expires > Date.now() + 60_000) return token.value;
  const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: c.client_email,
    scope: "https://www.googleapis.com/auth/cloud-vision",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const assertion = `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(c.private_key, "base64url")}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !data.access_token) {
    logServerError("vision: acceso", new Error(`HTTP ${res.status} ${data.error ?? ""}`));
    throw new HttpError(503, "La lectura de documentos no está disponible: Google no aceptó la credencial.");
  }
  token = { value: data.access_token, email: c.client_email, expires: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return token.value;
}

type Annotation = { fullTextAnnotation?: { pages?: VisionPage[] }; error?: { message?: string } };

/** Páginas con sus palabras y posiciones. `skipped`: páginas del PDF que no se leyeron por el límite de Google. */
export async function readWithVision(bytes: Buffer, mime: string): Promise<{ pages: VisionPage[]; skipped: number }> {
  const c = credentials();
  if (!c) throw new HttpError(503, "La lectura de documentos no está configurada en el servidor.");
  const pdf = mime === "application/pdf";
  const common = { features: [{ type: "DOCUMENT_TEXT_DETECTION" }], imageContext: { languageHints: ["es"] } };
  const content = bytes.toString("base64");
  try {
    const res = await fetch(`https://vision.googleapis.com/v1/${pdf ? "files" : "images"}:annotate`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${await accessToken(c)}` },
      // Sin "pages", Google lee las primeras 5 páginas del PDF.
      body: JSON.stringify({ requests: [pdf ? { ...common, inputConfig: { mimeType: mime, content } } : { ...common, image: { content } }] }),
      signal: AbortSignal.timeout(60_000),
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as { responses?: (Annotation & { responses?: Annotation[]; totalPages?: number })[]; error?: { status?: string; message?: string } };
    if (!res.ok) {
      logServerError("vision", new Error(`HTTP ${res.status} ${data.error?.status ?? ""} ${data.error?.message ?? ""}`));
      if (res.status === 401) token = null;
      if (res.status === 401 || res.status === 403) throw new HttpError(503, "La lectura de documentos no está disponible: revisa en Google Cloud que la facturación y Cloud Vision API estén activas.");
      if (res.status === 429) throw new HttpError(429, "Hay muchas lecturas en este momento. Intenta en un minuto.");
      if (res.status === 400) throw new HttpError(422, "No se pudo procesar ese archivo. Prueba con una foto JPG o un PDF más pequeño.");
      throw new HttpError(502, "No se pudo leer el documento en este momento. Intenta de nuevo.");
    }
    const outer = data.responses?.[0];
    const results = pdf ? (outer?.responses ?? []) : outer ? [outer] : [];
    const failed = outer?.error ?? results.find((r) => r.error)?.error;
    const pages = results.flatMap((r) => r.fullTextAnnotation?.pages ?? []);
    if (failed && pages.length === 0) {
      logServerError("vision: archivo", new Error(failed.message ?? "sin detalle"));
      throw new HttpError(422, "No se pudo procesar ese archivo. Prueba con una foto JPG o un PDF más pequeño.");
    }
    return { pages, skipped: pdf ? Math.max(0, (outer?.totalPages ?? 0) - PDF_MAX_PAGES) : 0 };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    logServerError("vision", error);
    throw new HttpError(502, "No se pudo leer el documento en este momento. Intenta de nuevo.");
  }
}
