import { resendCode } from "@/lib/email-codes";
import { handleError, readJson } from "@/lib/http";
import { requireHuman } from "@/lib/turnstile";

/** Envía un código nuevo para el mismo registro o recuperación y anula el anterior. Cuerpo: { verification_id, turnstile_token }. */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    await requireHuman(request, body.turnstile_token, "resend");
    return Response.json(await resendCode(request, body.verification_id), { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/auth/code/resend");
  }
}
