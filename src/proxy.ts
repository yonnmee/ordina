import { NextResponse, type NextRequest } from "next/server";
import { verifySession } from "@/lib/session-token";

/**
 * Proxy (antes "middleware"): primera barrera. Sin sesión firmada, las pantallas privadas mandan a /login
 * y las rutas /api privadas responden 401. Cada ruta además llama a requireBusinessSession, que es la que
 * entrega el business_id; esto solo evita que alguien sin sesión llegue siquiera a ellas.
 */
const COOKIE = "ordina_session";

/** Pantallas y APIs que no necesitan sesión (integraciones y cron traen su propia llave; health solo dice si Ordina responde). */
const PUBLIC_PAGES = ["/login", "/register", "/register/google"];
const PUBLIC_API = ["/api/auth/", "/api/integrations/", "/api/fiscal/cron", "/api/public/", "/api/health"];
/**
 * Páginas abiertas con o sin sesión: /subir/<token> es el enlace del QR que se abre en el teléfono, y /recuperar
 * también sirve con la sesión abierta, para crear o cambiar la contraseña.
 */
const OPEN_PAGES = ["/recuperar"];
const OPEN_PAGE_PREFIXES = ["/subir/"];

const isPublicApi = (path: string) => PUBLIC_API.some((p) => (p.endsWith("/") ? path.startsWith(p) : path === p));

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const session = await verifySession(request.cookies.get(COOKIE)?.value).catch(() => null);

  if (pathname.startsWith("/api/")) {
    if (isPublicApi(pathname) || session) return NextResponse.next();
    return Response.json({ error: "Sesión no iniciada o vencida." }, { status: 401 });
  }

  if (OPEN_PAGES.includes(pathname) || OPEN_PAGE_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();

  const isPublicPage = PUBLIC_PAGES.includes(pathname);
  if (isPublicPage) {
    // Con sesión, /login y /register mandan directo al panel.
    return session ? NextResponse.redirect(new URL("/venta", request.url)) : NextResponse.next();
  }
  if (session) return NextResponse.next();
  const login = new URL("/login", request.url);
  // La dirección principal muestra la página de entrada sin cambiar de dirección: es la que sale en Google.
  if (pathname === "/") return NextResponse.rewrite(login);
  return NextResponse.redirect(login);
}

export const config = {
  // Todo menos archivos estáticos y de Next.
  matcher: ["/((?!_next/|favicon|icon|apple-icon|.*\\.(?:png|jpg|jpeg|svg|ico|webp|woff2?|txt|xml)$).*)"],
};
