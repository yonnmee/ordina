import "server-only";
import type { RowDataPacket } from "mysql2/promise";
import type { Queryable } from "../db";
import type { DgiiProgress, DgiiStep } from "../dgii-steps";
import { HttpError } from "../http";
import { schemaFeatures } from "../schema";
import { saveSetting } from "../settings";
import { businessDateToday } from "../time";
import { dgiiProgress, MANUAL_STEP_KEYS, stepKey, stepValue } from "./onboarding";
import { getCertificateSummary } from "./profile";

async function savedSteps(db: Queryable, businessId: string): Promise<Map<string, string | null>> {
  if (!schemaFeatures().appSettings) return new Map();
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT setting_key, setting_value FROM business_settings WHERE business_id = ? AND setting_key IN (?)`,
    [businessId, MANUAL_STEP_KEYS as string[]],
  );
  return new Map(rows.map((r) => [String(r.setting_key), r.setting_value ?? null]));
}

/** ¿Hay una secuencia e-CF de Producción lista para usar? Mismas condiciones que takeNumber (ncfService.ts), de cualquier tipo. */
async function hasProductionSequence(db: Queryable, businessId: string): Promise<boolean> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT 1 FROM ncf_sequences
      WHERE business_id = ? AND series = 'E' AND dgii_environment = 'Prod' AND is_active
        AND next_number <= range_to AND (expires_on IS NULL OR expires_on >= ?) LIMIT 1`,
    [businessId, businessDateToday()],
  );
  return rows.length > 0;
}

export async function getDgiiProgress(db: Queryable, businessId: string): Promise<DgiiProgress> {
  if (!schemaFeatures().fiscal) return dgiiProgress({ available: false, saved: new Map(), certificate: false, sequences: false });
  const [saved, certificate, sequences] = await Promise.all([
    savedSteps(db, businessId),
    getCertificateSummary(db, businessId),
    hasProductionSequence(db, businessId),
  ]);
  return dgiiProgress({ available: true, saved, certificate: !!certificate?.is_valid, sequences });
}

/** Marca o desmarca un paso manual. Es solo una lista de avance: no cambia el modo fiscal, el ambiente ni la emisión. */
export async function setDgiiStep(db: Queryable, businessId: string, step: DgiiStep, done: boolean): Promise<void> {
  if (!schemaFeatures().fiscal) throw new HttpError(409, "La facturación fiscal todavía no está activa en la base de datos (falta la migración 012).");
  await saveSetting(db, businessId, stepKey(step), stepValue(done));
}
