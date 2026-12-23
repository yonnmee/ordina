// Nombre de una persona: solo letras (con tildes y ñ), separadas por espacio, guion o apóstrofo.

const NAME_PATTERN = /^\p{L}+(?:[ '’-]\p{L}+)*$/u;

/** "  María   Peña " → "María Peña". Devuelve null si está vacío o trae números u otros símbolos. */
export function parsePersonName(input: string): string | null {
  const name = input.normalize("NFC").trim().replace(/\s+/g, " ");
  return NAME_PATTERN.test(name) ? name : null;
}

/** Quita los números mientras se escribe. */
export function withoutDigits(input: string): string {
  return input.replace(/\p{N}/gu, "");
}
