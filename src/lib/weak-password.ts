import { COMMON_PASSWORDS } from "./common-passwords.ts";

/** Palabras que casi siempre van seguidas de un año o "123": solas no llegan a 8 letras o no salen en la lista en inglés. */
const WEAK_WORDS = [
  "admin", "administrador", "clave", "contrasena", "password", "pass", "qwerty", "usuario", "hola", "ordina", "ordinapos",
  "negocio", "colmado", "empanada", "empanadas", "dominicana", "dominicano", "republicadominicana", "santodomingo", "caja", "cajero",
  "teamo", "amor", "dios", "jesus", "cristo", "bendicion", "familia",
];
const SEQUENCES = ["01234567890123456789", "98765432109876543210", "abcdefghijklmnopqrstuvwxyz", "qwertyuiopasdfghjklzxcvbnm"];

/** Minúsculas, sin acentos ni espacios: "Contraseña 2027" y "contrasena2027" son la misma. */
const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, "");
/** Sin los números y signos del principio y del final. */
const core = (value: string) => value.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");

/**
 * ¿Es una contraseña que se adivina sin esfuerzo? Muy usada, repetida, en secuencia, o una palabra obvia más números.
 * `own` son datos que cualquiera conoce de la persona: su correo, su nombre y el de su negocio.
 */
export function isWeakPassword(password: string, own: readonly string[] = []): boolean {
  const value = plain(password);
  if (COMMON_PASSWORDS.has(password.toLowerCase()) || COMMON_PASSWORDS.has(value)) return true;
  if (new Set(value).size <= 3) return true;
  if (SEQUENCES.some((s) => s.includes(value))) return true;
  const word = core(value);
  // Todo números y signos: una fecha o un teléfono se prueban completos en segundos.
  if (!word) return value.length < 12;
  if (WEAK_WORDS.includes(word)) return true;
  return own.some((data) => {
    const local = data.includes("@") ? data.slice(0, data.indexOf("@")) : data;
    const parts = [data, local, ...local.split(/[\s._-]+/)].map(plain);
    return parts.some((p) => p.length >= 3 && (value === p || word === p || word === core(p)));
  });
}
