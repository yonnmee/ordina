import { createAccount } from "@/lib/accounts";
import { withTransaction } from "@/lib/db";
import { issueCode } from "@/lib/email-codes";
import { clearPendingGoogle, pendingGoogle } from "@/lib/google";
import { handleError, HttpError, readJson } from "@/lib/http";
import { businessFields } from "@/lib/registration";
import { startSession } from "@/lib/sign-in";

/**
 * Último paso del registro con Google: el nombre del negocio. La identidad sale de la cookie firmada, nunca del cuerpo.
 * Si Google responde por el correo (Gmail o Workspace) crea la cuenta y entra; si no, primero lo confirma con un código,
 * que se termina en POST /api/auth/register/verify. Cuerpo: { full_name, business_name, currency_symbol? }.
 */
export async function POST(request: Request) {
  try {
    const identity = await pendingGoogle();
    if (!identity) throw new HttpError(410, "Pasó mucho tiempo. Vuelve a tocar «Continuar con Google».");
    const registration = { ...businessFields(await readJson(request)), passwordHash: null, googleSub: identity.sub };
    if (!identity.authoritative) {
      return Response.json(await issueCode(request, { purpose: "register", email: identity.email, registration }), { status: 201 });
    }
    const userId = await withTransaction((conn) => createAccount(conn, { ...registration, email: identity.email }));
    await clearPendingGoogle();
    await startSession(userId);
    return Response.json({ ok: true, redirect: "/dashboard" }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/auth/google/register");
  }
}
