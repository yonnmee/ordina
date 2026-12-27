import { createAccount } from "@/lib/accounts";
import { withTransaction } from "@/lib/db";
import { checkCode, redeemCode } from "@/lib/email-codes";
import { clearPendingGoogle } from "@/lib/google";
import { handleError, HttpError, readJson } from "@/lib/http";
import { startSession } from "@/lib/sign-in";

/**
 * Registro, paso 2: con el código correcto crea usuario + negocio + membresía OWNER en una transacción e inicia sesión.
 * Cuerpo: { verification_id, code }.
 */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const { id, email, registration } = await checkCode("register", body.verification_id, body.code);
    if (!registration) throw new HttpError(410, "El código venció o ya no sirve. Pide uno nuevo.");
    const userId = await withTransaction(async (conn) => {
      await redeemCode(conn, id);
      return createAccount(conn, { ...registration, email });
    });
    await clearPendingGoogle();
    await startSession(userId);
    return Response.json({ ok: true, redirect: "/dashboard" }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/auth/register/verify");
  }
}
