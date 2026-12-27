import { createPublicKey, verify, type JsonWebKey } from "node:crypto";

// Comprobación del id_token de Google. Funciones puras (sin red ni variables de entorno) para poder probarlas.
// Reglas: https://developers.google.com/identity/gsi/web/guides/verify-google-id-token

export type GoogleKey = JsonWebKey & { kid?: string };

export type GoogleIdentity = {
  /** Identificador fijo de la cuenta de Google. */
  sub: string;
  email: string;
  name: string | null;
  /**
   * ¿Google garantiza que este correo es HOY de esta persona? Solo en @gmail.com y en Google Workspace (hd).
   * En otros correos Google los comprobó alguna vez, pero el buzón pudo cambiar de dueño.
   */
  authoritative: boolean;
};

const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const LEEWAY_SECONDS = 60;

const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;

/** kid de la llave con la que se firmó, para saber si hay que volver a pedir las llaves de Google. */
export function tokenKeyId(idToken: string): string | null {
  try {
    const { kid } = decode(idToken.split(".")[0]);
    return typeof kid === "string" ? kid : null;
  } catch {
    return null;
  }
}

/** Devuelve la identidad si la firma, el emisor, el destinatario, la fecha y el nonce son correctos; si no, lanza un error. */
export function verifyGoogleIdToken(
  idToken: string,
  keys: GoogleKey[],
  expected: { clientId: string; nonce: string; now?: number },
): GoogleIdentity {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("id_token mal formado");
  const header = decode(parts[0]);
  if (header.alg !== "RS256") throw new Error("id_token con algoritmo no aceptado");
  const key = keys.find((k) => k.kid === header.kid && k.kty === "RSA");
  if (!key) throw new Error("id_token firmado con una llave desconocida");
  const signed = Buffer.from(`${parts[0]}.${parts[1]}`);
  if (!verify("RSA-SHA256", signed, createPublicKey({ key, format: "jwk" }), Buffer.from(parts[2], "base64url"))) {
    throw new Error("id_token con firma no válida");
  }

  const claims = decode(parts[1]);
  const now = Math.floor((expected.now ?? Date.now()) / 1000);
  if (!ISSUERS.includes(claims.iss as string)) throw new Error("id_token de otro emisor");
  if (claims.aud !== expected.clientId) throw new Error("id_token para otra aplicación");
  if (claims.azp !== undefined && claims.azp !== expected.clientId) throw new Error("id_token para otra aplicación (azp)");
  if (typeof claims.exp !== "number" || claims.exp + LEEWAY_SECONDS <= now) throw new Error("id_token vencido");
  if (claims.nonce !== expected.nonce) throw new Error("id_token de otra solicitud (nonce)");
  if (typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 255) throw new Error("id_token sin sub");
  if (typeof claims.email !== "string" || !claims.email || claims.email.length > 254) throw new Error("id_token sin correo");
  if (claims.email_verified !== true) throw new Error("Google no ha comprobado ese correo");

  const email = claims.email.toLowerCase();
  return {
    sub: claims.sub,
    email,
    name: typeof claims.name === "string" && claims.name.trim() ? claims.name.trim().slice(0, 120) : null,
    authoritative: email.endsWith("@gmail.com") || (typeof claims.hd === "string" && claims.hd.length > 0),
  };
}
