import { requireAdmin } from "@/lib/auth";
import { listBanks } from "@/lib/banks";
import { getDb } from "@/lib/db";
import { handleError } from "@/lib/http";
import { schemaFeatures } from "@/lib/schema";

/** Bancos para transferencias (Banreservas y Popular) con los datos de la cuenta. */
export async function GET(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const db = await getDb();
    return Response.json({ banks: await listBanks(db), editable: schemaFeatures().bankAccounts });
  } catch (error) {
    return handleError(error, "GET /api/banks");
  }
}
