import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // CONFIGURACIÓN ahora se llama AJUSTES; los enlaces guardados siguen funcionando.
  async redirects() {
    return [{ source: "/configuracion", destination: "/ajustes", permanent: true }];
  },
};

export default nextConfig;
