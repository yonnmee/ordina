import "server-only";

/**
 * IP de quien hace la solicitud, solo para límites de uso (no para decidir permisos).
 * En producción se entra por Cloudflare, que manda la IP real en cf-connecting-ip.
 */
export function clientIp(request: Request): string | null {
  const value = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0];
  const ip = value?.trim();
  return ip && ip.length <= 64 ? ip : null;
}
