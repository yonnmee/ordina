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

const nextConfig: NextConfig = {
  poweredByHeader: false,
  allowedDevOrigins: lanHosts(),
  // Las secciones del panel no llevan datos propios (los piden a /api al abrir), así que el navegador puede guardar
  // la pantalla ya descargada y abrirla al toque durante una hora.
  experimental: { staleTimes: { static: 3600 } },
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
