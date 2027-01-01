import "server-only";
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { HttpError } from "./http";
import { isWeakPassword } from "./weak-password";

// scrypt con N=2^14: rápido en funciones serverless y todavía costoso para un ataque de fuerza bruta.
const N = 16384;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const MAX_MEMORY = 64 * 1024 * 1024;

function derive(password: string, salt: Buffer, n: number, r: number, p: number, length: number): Promise<Buffer> {
  const options: ScryptOptions = { N: n, r, p, maxmem: MAX_MEMORY };
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, length, options, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

/** Formato: scrypt$N$r$p$sal(base64)$hash(base64). */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, N, R, P, KEY_LENGTH);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, hash] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  try {
    const expected = Buffer.from(hash, "base64");
    const key = await derive(password, Buffer.from(salt, "base64"), Number(n), Number(r), Number(p), expected.length);
    return key.length === expected.length && timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

/** Marca de una cuenta creada con Google que todavía no tiene contraseña: no coincide con ninguna. */
export const NO_PASSWORD = "sin-contraseña";

/** Hash de relleno: gasta el mismo tiempo cuando el correo no existe, para no revelar qué correos están registrados. */
export const DUMMY_HASH = `scrypt$${N}$${R}$${P}$AAAAAAAAAAAAAAAAAAAAAA==$${"A".repeat(86)}==`;

/**
 * Reglas de una contraseña nueva (registro y recuperación). No se aplica al entrar: las de antes siguen sirviendo.
 * `own`: correo, nombre y negocio de la persona, que no pueden ser la contraseña.
 */
export function newPassword(value: unknown, own: readonly string[] = []): string {
  const password = typeof value === "string" ? value : "";
  if (password.length < 8) throw new HttpError(400, "La contraseña debe tener al menos 8 caracteres.");
  if (password.length > 200) throw new HttpError(400, "La contraseña es muy larga (máximo 200 caracteres).");
  if (isWeakPassword(password, own)) {
    throw new HttpError(400, "Esa contraseña es muy fácil de adivinar. Prueba con tres o cuatro palabras que no tengan relación.");
  }
  return password;
}
