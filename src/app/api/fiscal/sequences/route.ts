import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { withTransaction } from "@/lib/db";
import { createSequence } from "@/lib/fiscal/ncfService";
import { requireProfile } from "@/lib/fiscal/profile";
import { isoDate } from "@/lib/fiscal/purchases";
import { KINDS, type ReceiptKind } from "@/lib/fiscal/types";
import { handleError, HttpError, readJson } from "@/lib/http";

/** Registra un rango de comprobantes que autorizó la DGII. */
export async function POST(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const body = await readJson(request);
    if (!KINDS.includes(body.kind as ReceiptKind)) throw new HttpError(400, "Elige el tipo de comprobante.");
    if (body.series !== "B" && body.series !== "E") throw new HttpError(400, "Elige la serie: B o E.");
    const { series } = body;
    const integer = (value: unknown, field: string) => {
      if (!Number.isSafeInteger(value) || (value as number) < 0) throw new HttpError(400, `${field} debe ser un número entero.`);
      return value as number;
    };
    const from = integer(body.range_from, "«Desde»");
    const id = await withTransaction(async (conn) =>
      createSequence(conn, await requireProfile(conn, session.businessId), {
        kind: body.kind as ReceiptKind,
        series,
        range_from: from,
        range_to: integer(body.range_to, "«Hasta»"),
        next_number: integer(body.next_number ?? from, "El próximo número"),
        expires_on: isoDate(body.expires_on, "La fecha de vencimiento", { required: false }),
        alert_threshold: integer(body.alert_threshold ?? 50, "El aviso"),
      }),
    );
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    return handleError(error, "POST /api/fiscal/sequences");
  }
}
