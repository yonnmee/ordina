import { appOrigin, beginGoogle } from "@/lib/google";
import { logServerError } from "@/lib/http";
import { goTo, requestOrigin } from "@/lib/request-info";

/** Botón "Continuar con Google": manda a Google. La respuesta llega a /api/auth/google/callback. */
export async function GET(request: Request) {
  try {
    // Google devuelve a PUBLIC_APP_URL. Si se entró por otra dirección (www, azurewebsites.net), primero se pasa a esa,
    // porque la cookie del paso siguiente solo existe en la dirección que la creó. Una sola vez, para no dar vueltas.
    const origin = appOrigin(request);
    if (origin !== requestOrigin(request) && !new URL(request.url).searchParams.has("d")) return goTo(`${origin}/api/auth/google?d=1`);
    return goTo((await beginGoogle(request)) ?? "/login?google=no-disponible");
  } catch (error) {
    logServerError("GET /api/auth/google", error);
    return goTo("/login?google=error");
  }
}
