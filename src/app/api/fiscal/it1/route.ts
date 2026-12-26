import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isPeriod } from "@/lib/fiscal/dgiiTxtExporter";
import { download } from "@/lib/fiscal/downloads";
import { it1Report, saveAdjustments } from "@/lib/fiscal/it1Data";
import { it1Pdf, it1Xlsx } from "@/lib/fiscal/it1Files";
import { requireProfile } from "@/lib/fiscal/profile";
import { handleError, HttpError, readJson } from "@/lib/http";
import { isCents } from "@/lib/money";

/** Reporte de apoyo del IT-1 y Anexo A: ?period=AAAAMM&format=json|xlsx|pdf */
export async function GET(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const params = new URL(request.url).searchParams;
    const period = params.get("period");
    if (!isPeriod(period)) throw new HttpError(400, "Elige el mes.");
    const db = await getDb();
    const profile = await requireProfile(db, session.businessId);
    const report = await it1Report(db, profile, period);
    const format = params.get("format") ?? "json";
    if (format === "xlsx") {
      return download(new Uint8Array(await it1Xlsx(profile, report)), `IT1_${period}.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    }
    if (format === "pdf") return download(await it1Pdf(profile, report), `IT1_${period}.pdf`, "application/pdf");
    return Response.json(report);
  } catch (error) {
    return handleError(error, "GET /api/fiscal/it1");
  }
}

/** Montos del mes que Ordina no conoce: saldo anterior, retenciones de tarjetas, otros pagos e ITBIS de Aduanas. */
export async function PUT(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const body = await readJson(request);
    if (!isPeriod(body.period)) throw new HttpError(400, "Elige el mes.");
    const amount = (key: string) => {
      const v = body[key] ?? 0;
      if (!isCents(v)) throw new HttpError(400, "Uno de los montos no es válido.");
      return v;
    };
    const db = await getDb();
    await requireProfile(db, session.businessId);
    await saveAdjustments(db, session.businessId, body.period, {
      previous_credit_cents: amount("previous_credit_cents"),
      card_withholding_cents: amount("card_withholding_cents"),
      other_payments_cents: amount("other_payments_cents"),
      import_itbis_cents: amount("import_itbis_cents"),
    });
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "PUT /api/fiscal/it1");
  }
}
