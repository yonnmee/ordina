import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { DgiiStep } from "@/lib/dgii-steps";
import { manualStepError } from "@/lib/fiscal/onboarding";
import { getDgiiProgress, setDgiiStep } from "@/lib/fiscal/onboardingService";
import { handleError, HttpError, readJson } from "@/lib/http";

/** Avance de los pasos para que la DGII autorice el negocio (DgiiProgress). */
export async function GET(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    return Response.json(await getDgiiProgress(await getDb(), session.businessId));
  } catch (error) {
    return handleError(error, "GET /api/fiscal/onboarding");
  }
}

/** Marca o desmarca un paso manual. Cuerpo: { step, done: boolean }. Devuelve el DgiiProgress nuevo. */
export async function PUT(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { step, done } = await readJson(request);
    const invalid = manualStepError(step);
    if (invalid) throw new HttpError(400, invalid);
    if (typeof done !== "boolean") throw new HttpError(400, "Di si el paso está hecho o no.");
    const db = await getDb();
    await setDgiiStep(db, session.businessId, step as DgiiStep, done);
    return Response.json(await getDgiiProgress(db, session.businessId));
  } catch (error) {
    return handleError(error, "PUT /api/fiscal/onboarding");
  }
}
