import "server-only";
import { ENVIRONMENT_PATH } from "./ecfXmlBuilder";
import type { DgiiEnvironment } from "./types";
import { type SigningCredentials, signXml } from "./xml-signer";

/**
 * CONNECTION: la DGII no responde o falla (abre contingencia). AUTH: no acepta el certificado o el token.
 * REJECTED: recibió la solicitud y la devolvió con un error.
 */
export class DgiiError extends Error {
  constructor(
    public kind: "CONNECTION" | "AUTH" | "REJECTED",
    message: string,
    public status: number | null = null,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 15_000;
/** Direcciones oficiales. Se pueden cambiar por variables de entorno para probar con un simulador. */
const ecfBase = () => (process.env.DGII_ECF_BASE_URL || "https://ecf.dgii.gov.do").replace(/\/+$/, "");
const fcBase = () => (process.env.DGII_FC_BASE_URL || "https://fc.dgii.gov.do").replace(/\/+$/, "");

export type DgiiCredentials = SigningCredentials & { serial_number: string };
export type Dgii = { environment: DgiiEnvironment; rnc: string; credentials: DgiiCredentials };

async function send(url: string, init: RequestInit): Promise<{ status: number; body: string }> {
  try {
    const response = await fetch(url, { ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = await response.text();
    if (response.status >= 500 || response.status === 429) throw new DgiiError("CONNECTION", `La DGII respondió con error ${response.status}.`, response.status);
    return { status: response.status, body };
  } catch (error) {
    if (error instanceof DgiiError) throw error;
    const timeout = (error as Error).name === "TimeoutError";
    throw new DgiiError("CONNECTION", timeout ? "La DGII no respondió a tiempo." : "No se pudo conectar con la DGII.");
  }
}

function xmlForm(xml: string, fileName: string): FormData {
  const form = new FormData();
  form.append("xml", new Blob([xml], { type: "text/xml" }), fileName);
  return form;
}

type Json = Record<string, unknown>;
function parseJson(body: string): Json | Json[] | null {
  try {
    const value = JSON.parse(body);
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

/** Junta los mensajes que devuelve la DGII, que vienen en formas distintas según el servicio. */
function messagesOf(value: unknown): string {
  if (!value || typeof value !== "object") return typeof value === "string" ? value.slice(0, 500) : "";
  const v = value as Json;
  const list = [v.mensajes, v.mensaje, v.error].flatMap((m) => (Array.isArray(m) ? m : m ? [m] : []));
  return list
    .map((m) => (typeof m === "string" ? m : [(m as Json).codigo, (m as Json).valor].filter((x) => x !== undefined && x !== "" && x !== 0).join(": ")))
    .filter(Boolean)
    .join(" · ")
    .slice(0, 2000);
}

// ---------- Autenticación ----------

const tokens = new Map<string, { token: string; expires: number }>();
const tokenKey = (d: Dgii) => `${d.environment}|${d.rnc}|${d.credentials.serial_number}`;

/** Pide la semilla, la firma con el certificado del negocio y la cambia por un token (dura 1 hora). */
export async function authenticate(dgii: Dgii, { fresh = false } = {}): Promise<string> {
  const cached = tokens.get(tokenKey(dgii));
  if (!fresh && cached && cached.expires > Date.now()) return cached.token;
  tokens.delete(tokenKey(dgii));
  const base = `${ecfBase()}/${ENVIRONMENT_PATH[dgii.environment]}/autenticacion/api/Autenticacion`;
  const seed = await send(`${base}/Semilla`, { headers: { accept: "application/xml" } });
  if (seed.status !== 200 || !seed.body.includes("SemillaModel")) throw new DgiiError("CONNECTION", "La DGII no entregó la semilla de autenticación.", seed.status);
  const signed = signXml(seed.body, dgii.credentials);
  const answer = await send(`${base}/ValidarSemilla`, { method: "POST", headers: { accept: "application/json" }, body: xmlForm(signed, "semilla.xml") });
  const data = parseJson(answer.body) as Json | null;
  if (answer.status !== 200 || typeof data?.token !== "string") {
    throw new DgiiError("AUTH", `La DGII no aceptó el certificado. ${messagesOf(data ?? answer.body)}`.trim(), answer.status);
  }
  const expires = Date.parse(String(data.expira ?? ""));
  // Un minuto de margen; si no dice cuándo vence, 50 minutos.
  tokens.set(tokenKey(dgii), { token: data.token, expires: (Number.isNaN(expires) ? Date.now() + 51 * 60_000 : expires) - 60_000 });
  return data.token;
}

/** Solicitud con token. Si el token venció antes de tiempo, pide otro y repite una sola vez. */
async function authorized(dgii: Dgii, url: string, init: () => RequestInit): Promise<{ status: number; body: string }> {
  for (const fresh of [false, true]) {
    const token = await authenticate(dgii, { fresh });
    const base = init();
    const response = await send(url, { ...base, headers: { accept: "application/json", authorization: `Bearer ${token}` } });
    if (response.status !== 401) return response;
  }
  throw new DgiiError("AUTH", "La DGII no aceptó el token de acceso.", 401);
}

const post = (dgii: Dgii, url: string, xml: string, fileName: string) => authorized(dgii, url, () => ({ method: "POST", body: xmlForm(xml, fileName) }));
const get = (dgii: Dgii, url: string) => authorized(dgii, url, () => ({ method: "GET" }));
const ecfUrl = (d: Dgii, path: string) => `${ecfBase()}/${ENVIRONMENT_PATH[d.environment]}/${path}`;
const fcUrl = (d: Dgii, path: string) => `${fcBase()}/${ENVIRONMENT_PATH[d.environment]}/${path}`;

// ---------- Servicios ----------

export type Verdict = {
  status: "SENT" | "ACCEPTED" | "CONDITIONAL" | "REJECTED";
  track_id: string | null;
  message: string;
  http_status: number;
  raw: string;
};

/** Códigos de estado: 1 aceptado, 2 rechazado, 3 en proceso, 4 aceptado condicional, 0 no encontrado. */
function statusOf(code: unknown): Verdict["status"] | null {
  return ({ 1: "ACCEPTED", 2: "REJECTED", 3: "SENT", 4: "CONDITIONAL" } as const)[Number(code)] ?? null;
}

function verdict(response: { status: number; body: string }, trackId: string | null): Verdict | null {
  const data = parseJson(response.body) as Json | null;
  const status = statusOf(data?.codigo);
  if (response.status !== 200 || !status) return null;
  return { status, track_id: trackId, message: messagesOf(data), http_status: response.status, raw: response.body };
}

/** Recepción de e-CF completos. La DGII los procesa después: aquí solo da un trackId. */
export async function sendEcf(dgii: Dgii, xml: string, fileName: string): Promise<Verdict> {
  const response = await post(dgii, ecfUrl(dgii, "recepcion/api/FacturasElectronicas"), xml, fileName);
  const data = parseJson(response.body) as Json | null;
  if (typeof data?.trackId === "string" && data.trackId) {
    return { status: "SENT", track_id: data.trackId, message: messagesOf(data), http_status: response.status, raw: response.body };
  }
  throw new DgiiError("REJECTED", messagesOf(data ?? response.body) || `La DGII no recibió el comprobante (${response.status}).`, response.status);
}

/** Recepción del resumen de una factura de consumo menor de RD$250,000. Responde de una vez. */
export async function sendRfce(dgii: Dgii, xml: string, fileName: string): Promise<Verdict> {
  const response = await post(dgii, fcUrl(dgii, "recepcionfc/api/recepcion/ecf"), xml, fileName);
  const result = verdict(response, null);
  if (result) return result;
  throw new DgiiError("REJECTED", messagesOf(parseJson(response.body) ?? response.body) || `La DGII no recibió el resumen (${response.status}).`, response.status);
}

/** Resultado de un trackId. null si la DGII todavía no lo encuentra. */
export async function checkTrack(dgii: Dgii, trackId: string): Promise<Verdict | null> {
  return verdict(await get(dgii, ecfUrl(dgii, `consultaresultado/api/Consultas/Estado?TrackId=${encodeURIComponent(trackId)}`)), trackId);
}

/** ¿Ya había llegado este e-NCF? Se usa antes de reenviar uno cuya respuesta se perdió. CerteCF no tiene este servicio. */
export async function findTrackId(dgii: Dgii, encf: string): Promise<string | null> {
  if (dgii.environment === "CerteCF") return null;
  const response = await get(dgii, ecfUrl(dgii, `consultatrackids/api/TrackIds/Consulta?RncEmisor=${dgii.rnc}&Encf=${encf}`));
  const data = parseJson(response.body);
  const list = Array.isArray(data) ? data : data ? [data] : [];
  const usable = list.filter((d) => typeof d.trackId === "string" && d.trackId);
  // El último envío es el que vale.
  return response.status === 200 && usable.length > 0 ? String(usable[usable.length - 1].trackId) : null;
}

export async function findRfce(dgii: Dgii, encf: string, securityCode: string): Promise<Verdict | null> {
  const query = `RNC_Emisor=${dgii.rnc}&ENCF=${encf}&Cod_Seguridad_eCF=${encodeURIComponent(securityCode)}`;
  return verdict(await get(dgii, fcUrl(dgii, `consultarfce/api/Consultas/Consulta?${query}`)), null);
}

export type Reply = { accepted: boolean; message: string; http_status: number; raw: string };

function reply(response: { status: number; body: string }): Reply {
  const data = parseJson(response.body) as Json | null;
  return { accepted: response.status === 200 && Number(data?.codigo) === 1, message: messagesOf(data ?? response.body), http_status: response.status, raw: response.body };
}

/** Anulación de secuencias electrónicas sin usar (ANECF). CerteCF no tiene este servicio. */
export async function sendAnecf(dgii: Dgii, xml: string, fileName: string): Promise<Reply> {
  return reply(await post(dgii, ecfUrl(dgii, "anulacionrangos/api/Operaciones/AnularRango"), xml, fileName));
}

/** Aprobación o rechazo comercial de un e-CF recibido (ACECF). */
export async function sendAcecf(dgii: Dgii, xml: string, fileName: string): Promise<Reply> {
  return reply(await post(dgii, ecfUrl(dgii, "aprobacioncomercial/api/AprobacionComercial"), xml, fileName));
}
