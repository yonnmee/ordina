import { createHash, timingSafeEqual } from "node:crypto";
import type { RowDataPacket } from "mysql2/promise";
import { getDb } from "@/lib/db";
import { syncBusiness } from "@/lib/fiscal/contingency";
import { handleError, HttpError, logServerError } from "@/lib/http";
import { schemaFeatures } from "@/lib/schema";

export const maxDuration = 60;

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * Repaso programado de los negocios con algo pendiente con la DGII. En Azure lo dispara
 * .github/workflows/fiscal-cron.yml (cada día); manda
 * "Authorization: Bearer CRON_SECRET"; sin esa variable la ruta queda cerrada.
 */
export async function GET(request: Request) {
  try {
    const secret = process.env.CRON_SECRET;
    const given = request.headers.get("authorization") ?? "";
    if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) throw new HttpError(401, "No autorizado.");
    const db = await getDb();
    if (!schemaFeatures().fiscal) return Response.json({ businesses: 0 });
    const [rows] = await db.query<RowDataPacket[]>(
      `SELECT p.business_id FROM fiscal_profiles p
        WHERE EXISTS (SELECT 1 FROM fiscal_receipts r WHERE r.business_id = p.business_id AND r.status = 'ISSUED' AND r.dgii_status IN ('PENDING', 'SENDING', 'SENT'))
           OR EXISTS (SELECT 1 FROM contingencia_queue q WHERE q.business_id = p.business_id AND q.status IN ('PENDING', 'PROCESSING'))
           OR EXISTS (SELECT 1 FROM ncf_range_voids v WHERE v.business_id = p.business_id AND v.dgii_status = 'PENDING')
        ORDER BY p.last_probe_at LIMIT 200`,
    );
    const started = Date.now();
    let done = 0;
    for (const { business_id: id } of rows) {
      if (Date.now() - started > 15_000) break;
      await syncBusiness(id).catch((error) => logServerError("cron fiscal", error));
      done += 1;
    }
    return Response.json({ businesses: done, waiting: rows.length - done });
  } catch (error) {
    return handleError(error, "GET /api/fiscal/cron");
  }
}
