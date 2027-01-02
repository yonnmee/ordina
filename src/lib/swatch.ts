/**
 * Color de cada categoría del catálogo, para reconocer los productos de un vistazo en Venta sin leer cada tarjeta.
 * No se guarda en la base: sale del identificador de la categoría, así que la misma categoría tiene siempre el mismo color
 * en todos los equipos. Los colores están en globals.css (--swatch-1 … --swatch-8).
 */
export const SWATCH_COUNT = 8;

/** Número estable (0 … SWATCH_COUNT-1) a partir de un texto. */
export function swatchIndex(key: string): number {
  let hash = 2166136261; // FNV-1a
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % SWATCH_COUNT;
}

/**
 * Un color por categoría. Si dos caen en el mismo, la segunda (en orden de identificador) toma el siguiente libre, para que
 * hasta 8 categorías se distingan. Con más de 8 se repiten.
 */
export function categorySwatches(categoryIds: Iterable<string>): Map<string, number> {
  const ids = [...new Set(categoryIds)].sort();
  const taken = new Set<number>();
  const result = new Map<string, number>();
  for (const id of ids) {
    let index = swatchIndex(id);
    if (taken.size < SWATCH_COUNT) {
      while (taken.has(index)) index = (index + 1) % SWATCH_COUNT;
    }
    taken.add(index);
    result.set(id, index);
  }
  return result;
}

/** Inicial para la tarjeta del producto: la primera letra o número del nombre, en mayúscula. */
export function productInitial(name: string): string {
  const match = name.trim().match(/[\p{L}\p{N}]/u);
  return match ? match[0].toLocaleUpperCase("es-DO") : "•";
}
