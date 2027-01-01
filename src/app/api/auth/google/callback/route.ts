import { clearPendingGoogle, googleIdentity, resolveGoogle, savePendingGoogle, takeLoginState } from "@/lib/google";
import { HttpError, logServerError } from "@/lib/http";
import { goTo } from "@/lib/request-info";
import { startSession } from "@/lib/sign-in";

/**
 * Vuelta de Google. Comprueba state, cambia el código por el id_token, lo verifica y decide: entrar, pedir el nombre
 * del negocio o pedir una vez la contraseña de la cuenta que ya existe. Los errores se explican en /login?google=…
 */
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const login = await takeLoginState(params.get("state"));
    if (!login) return goTo("/login?google=vencido");
    const code = params.get("code");
    if (!code) return goTo(params.get("error") === "access_denied" ? "/login?google=cancelado" : "/login?google=error");
    const identity = await googleIdentity(code, login);
    const outcome = await resolveGoogle(identity);
    if (outcome.kind === "enter") {
      await clearPendingGoogle();
      await startSession(outcome.userId, { notifyNew: true });
      return goTo("/venta");
    }
    if (outcome.kind === "other-account") return goTo("/login?google=otra-cuenta");
    await savePendingGoogle(identity);
    return goTo(outcome.kind === "register" ? "/register/google" : "/login?google=conectar");
  } catch (error) {
    if (error instanceof HttpError && error.status === 403) return goTo("/login?google=sin-negocio");
    logServerError("GET /api/auth/google/callback", error);
    return goTo("/login?google=error");
  }
}
