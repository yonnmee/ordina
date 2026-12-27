import { changePassword } from "@/lib/accounts";
import { forgetSessionVersion } from "@/lib/auth";
import { notifyPasswordChanged } from "@/lib/auth-emails";
import { withTransaction } from "@/lib/db";
import { checkCode, redeemCode } from "@/lib/email-codes";
import { connectPendingGoogle } from "@/lib/google";
import { handleError, readJson } from "@/lib/http";
import { hashPassword, newPassword } from "@/lib/password";
import { startSession } from "@/lib/sign-in";

/**
 * Recuperar contraseña, paso 2: con el código correcto guarda la contraseña nueva, cierra las sesiones abiertas
 * y entra. Cuerpo: { verification_id, code, password (mínimo 8) }.
 */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const password = newPassword(body.password); // antes del código, para no gastar un intento por una contraseña corta
    const { id, email } = await checkCode("reset", body.verification_id, body.code);
    const passwordHash = await hashPassword(password);
    const userId = await withTransaction(async (conn) => {
      await redeemCode(conn, id);
      return changePassword(conn, email, passwordHash);
    });
    forgetSessionVersion(userId);
    notifyPasswordChanged(email);
    await startSession(userId);
    await connectPendingGoogle(userId);
    return Response.json({ ok: true, redirect: "/venta" });
  } catch (error) {
    return handleError(error, "POST /api/auth/password/reset");
  }
}
