import "server-only";
import { getDb } from "./db";
import { HttpError } from "./http";
import { buildRangeReport, buildReport, getDefaultShift, getShift, isUuid, parseChannel } from "./queries";
import { dateRangeError } from "./time";
import type { Report } from "./types";

/**
 * Lee los parámetros y arma el reporte: ?from y ?to (rango de fechas) o ?shift_id (un turno), más ?channel.
 * Sin rango ni shift_id: turno abierto o el último.
 */
export async function reportFromRequest(request: Request, businessId: string): Promise<Report | null> {
  const params = new URL(request.url).searchParams;
  const channel = parseChannel(params.get("channel"));
  if (channel === undefined) throw new HttpError(400, "Canal no válido.");
  const db = (await getDb());
  const from = params.get("from");
  const to = params.get("to");
  if (from || to) {
    const rangeError = dateRangeError(from, to);
    if (rangeError) throw new HttpError(400, rangeError);
    return buildRangeReport(db, businessId, from!, to!, channel);
  }
  const shiftId = params.get("shift_id");
  let shift;
  if (shiftId) {
    if (!isUuid(shiftId)) throw new HttpError(400, "Turno no válido.");
    shift = await getShift(db, businessId, shiftId);
    if (!shift) throw new HttpError(404, "Turno no encontrado.");
  } else {
    shift = await getDefaultShift(db, businessId);
    if (!shift) return null;
  }
  return buildReport(db, businessId, shift, channel);
}
