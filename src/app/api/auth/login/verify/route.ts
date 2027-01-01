import { withTransaction } from "@/lib/db";
import { checkCode, redeemCode } from "@/lib/email-codes";
import { connectPendingGoogle } from "@/lib/google";
import { handleError, HttpError, readJson } from "@/lib/http";
import { startSession } from "@/lib/sign-in";

/**
 * Entrada, paso 2: con el código del correo registra este navegador como dispositivo, abre la sesión y avisa por correo
 * que se entró desde un dispositivo nuevo. Confirmar el código también confirma el correo de la cuenta (las de antes
 * no lo tenían confirmado). Cuerpo: { verification_id, code }.
 */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const { id, login } = await checkCode("login", body.verification_id, body.code);
    if (!login) throw new HttpError(410, "El código venció o ya no sirve. Pide uno nuevo.");
    await withTransaction(async (conn) => {
      await redeemCode(conn, id);
      await conn.query(`UPDATE users SET email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP()) WHERE id = ?`, [login.userId]);
    });
    await startSession(login.userId, { notifyNew: true });
    await connectPendingGoogle(login.userId);
    return Response.json({ ok: true, redirect: "/venta" });
  } catch (error) {
    return handleError(error, "POST /api/auth/login/verify");
  }
}
