import { resendCode } from "@/lib/email-codes";
import { handleError, readJson } from "@/lib/http";

/** Envía un código nuevo para el mismo registro o recuperación y anula el anterior. Cuerpo: { verification_id }. */
export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    return Response.json(await resendCode(request, body.verification_id), { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/auth/code/resend");
  }
}
