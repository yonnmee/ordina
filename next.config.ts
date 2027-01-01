import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

/**
 * En desarrollo, el teléfono abre el enlace del QR con la IP de esta computadora en la red local
 * (por ejemplo http://192.168.1.20:3000/subir/...). Next solo acepta "localhost" por defecto, así que
 * se permiten las IPs locales de esta máquina. No aplica en producción.
 */
function lanHosts(): string[] {
  return Object.values(networkInterfaces())
    .flatMap((list) => list ?? [])
    .filter((a) => a.family === "IPv4" && !a.internal)
    .map((a) => a.address);
}

/**
 * Encabezados de seguridad. Nadie puede mostrar Ordina dentro de otra página (frame-ancestors), y la política completa va
 * primero en modo de aviso (Report-Only): el navegador anota en la consola lo que bloquearía, sin bloquearlo.
 * HSTS se pone en Cloudflare, no aquí.
 */
const CSP_ENFORCED = "object-src 'none'; base-uri 'self'; frame-ancestors 'none'";
const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-src https://challenges.cloudflare.com",
  "form-action 'self'",
].join("; ");

const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP_ENFORCED },
  // En desarrollo Next usa eval y websockets, y solo llenaría la consola de avisos.
  ...(process.env.NODE_ENV === "production" ? [{ key: "Content-Security-Policy-Report-Only", value: CSP_REPORT_ONLY }] : []),
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: lanHosts(),
  // Las secciones del panel no llevan datos propios (los piden a /api al abrir), así que el navegador puede guardar
  // la pantalla ya descargada y abrirla al toque durante una hora.
  experimental: { staleTimes: { static: 3600 } },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // CONFIGURACIÓN ahora se llama AJUSTES; los enlaces guardados siguen funcionando.
  async redirects() {
    return [
      { source: "/configuracion", destination: "/ajustes", permanent: true },
      { source: "/pos", destination: "/venta", permanent: true },
      { source: "/ventas", destination: "/venta", permanent: true },
      { source: "/reportes", destination: "/reporte", permanent: true },
    ];
  },
};

export default nextConfig;
