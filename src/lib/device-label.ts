/**
 * Nombre corto de un dispositivo a partir de su User-Agent: "Chrome en Windows". Solo sale de palabras de esta lista,
 * nunca texto del navegador, porque va en correos y en pantalla.
 */
export function deviceLabel(userAgent: string | null | undefined): string {
  const s = userAgent ?? "";
  const os = /iPhone/.test(s) ? "iPhone" : /iPad/.test(s) ? "iPad" : /Android/.test(s) ? "Android" : /Windows/.test(s) ? "Windows"
    : /Macintosh|Mac OS X/.test(s) ? "Mac" : /CrOS/.test(s) ? "Chromebook" : /Linux/.test(s) ? "Linux" : null;
  const browser = /Edg(e|A|iOS)?\//.test(s) ? "Edge" : /OPR\/|Opera/.test(s) ? "Opera" : /SamsungBrowser/.test(s) ? "Samsung Internet"
    : /Firefox\/|FxiOS/.test(s) ? "Firefox" : /Chrome\/|CriOS/.test(s) ? "Chrome" : /Safari\//.test(s) ? "Safari" : null;
  if (browser && os) return `${browser} en ${os}`;
  return browser ?? os ?? "Dispositivo desconocido";
}
