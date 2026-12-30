// Avance de los pasos para que la DGII autorice al negocio (ver dgii-steps.ts). Funciones puras: de los datos a DgiiProgress.
import { AUTO_STEPS, DGII_STEPS, type DgiiProgress, type DgiiStep, isManualStep } from "../dgii-steps.ts";

const PREFIX = "dgii_step_";

/** Cada paso manual es una fila de business_settings: marcar dos a la vez no pisa ninguno. */
export type DgiiStepKey = `${typeof PREFIX}${DgiiStep}`;
export const stepKey = (step: DgiiStep): DgiiStepKey => `${PREFIX}${step}`;
export const MANUAL_STEP_KEYS: readonly DgiiStepKey[] = DGII_STEPS.filter(isManualStep).map(stepKey);

export const stepValue = (done: boolean) => (done ? "1" : "0");

export function dgiiProgress(input: {
  /** Tablas fiscales listas. Si no, nada cuenta como hecho. */
  available: boolean;
  /** Filas de business_settings del negocio (clave → valor). */
  saved: ReadonlyMap<string, string | null>;
  /** Hay un certificado digital vigente. */
  certificate: boolean;
  /** Hay una secuencia de serie E en Producción que se puede usar hoy. */
  sequences: boolean;
}): DgiiProgress {
  const isDone = (step: DgiiStep) => {
    if (!input.available) return false;
    if (step === "certificado") return input.certificate;
    if (step === "secuencias") return input.sequences;
    return input.saved.get(stepKey(step)) === stepValue(true);
  };
  const done = Object.fromEntries(DGII_STEPS.map((step) => [step, isDone(step)])) as Record<DgiiStep, boolean>;
  return { available: input.available, done, completed: DGII_STEPS.filter((step) => done[step]).length, total: DGII_STEPS.length };
}

/** Por qué no se puede marcar ese paso a mano, o null si se puede. */
export function manualStepError(step: unknown): string | null {
  if (isManualStep(step)) return null;
  if ((AUTO_STEPS as readonly unknown[]).includes(step)) return "Ordina marca ese paso solo, cuando el certificado o las secuencias de Producción están listos.";
  return "Ese paso no existe.";
}
