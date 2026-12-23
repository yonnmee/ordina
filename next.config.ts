import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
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
