import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/**
 * Las pantallas privadas no se bloquean aquí: llevan `noindex` (src/app/layout.tsx) y Google tiene que poder abrirlas para
 * verlo. Cloudflare agrega su propio texto encima de este archivo.
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: "/api/" }, sitemap: `${SITE_URL}/sitemap.xml` };
}
