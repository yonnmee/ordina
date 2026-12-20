import "server-only";
import { getDb } from "./db";
import { HttpError } from "./http";
import { buildReport, getDefaultShift, getShift, isUuid, parseChannel } from "./queries";
import type { Report } from "./types";

/** Lee ?shift_id y ?channel y arma el reporte. Sin shift_id: turno abierto o el último. */
export async function reportFromRequest(request: Request): Promise<Report | null> {
  const params = new URL(request.url).searchParams;
  const channel = parseChannel(params.get("channel"));
  if (channel === undefined) throw new HttpError(400, "Canal no válido.");
  const db = (await getDb());
  const shiftId = params.get("shift_id");
  let shift;
  if (shiftId) {
    if (!isUuid(shiftId)) throw new HttpError(400, "Turno no válido.");
    shift = await getShift(db, shiftId);
    if (!shift) throw new HttpError(404, "Turno no encontrado.");
  } else {
    shift = await getDefaultShift(db);
    if (!shift) return null;
  }
  return buildReport(db, shift, channel);
}
