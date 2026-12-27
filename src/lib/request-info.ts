import "server-only";

/**
 * IP de quien hace la solicitud, solo para límites de uso (no para decidir permisos).
 * En producción se entra por Cloudflare, que manda la IP real en cf-connecting-ip.
 */
export function clientIp(request: Request): string | null {
  const value = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0];
  // Azure agrega el puerto en x-forwarded-for ("1.2.3.4:50123").
  const ip = value?.trim().replace(/^(\d+\.\d+\.\d+\.\d+):\d+$/, "$1");
  return ip && ip.length <= 64 ? ip : null;
}

/** Dirección con la que se abrió la app (esquema y host), según el proxy. No sirve para decidir permisos: la manda el cliente. */
export function requestOrigin(request: Request): string {
  // Detrás de Cloudflare y Azure estos encabezados pueden traer varios valores ("a, b"): vale el primero.
  const first = (name: string) => request.headers.get(name)?.split(",")[0]?.trim() || null;
  const host = first("x-forwarded-host") ?? first("host") ?? "localhost:3000";
  const proto = first("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
  return `${proto}://${host}`;
}

/** Redirección con dirección relativa: detrás del proxy, request.url puede traer el host interno. */
export function goTo(location: string): Response {
  return new Response(null, { status: 303, headers: { Location: location, "Cache-Control": "no-store" } });
}
