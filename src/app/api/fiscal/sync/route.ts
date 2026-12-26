import { requireBusinessSession } from "@/lib/auth";
import { syncBusiness } from "@/lib/fiscal/contingency";
import { handleError } from "@/lib/http";

export const maxDuration = 60;

/** Prueba la conexión con la DGII y envía lo pendiente. ?auto=1 respeta las esperas entre intentos. */
export async function POST(request: Request) {
  try {
    const { businessId } = await requireBusinessSession(request);
    const auto = new URL(request.url).searchParams.get("auto") === "1";
    return Response.json(await syncBusiness(businessId, { force: !auto }));
  } catch (error) {
    return handleError(error, "POST /api/fiscal/sync");
  }
}
