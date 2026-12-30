// Pasos para que la DGII autorice a un negocio como emisor electrónico (e-CF). Compartido por el servidor y las pantallas.

export const DGII_STEPS = ["certificado", "solicitud", "postulacion", "pruebas", "url-produccion", "declaracion", "autorizacion", "secuencias"] as const;
export type DgiiStep = (typeof DGII_STEPS)[number];

/** Los marca Ordina con lo que hay en la base; la persona no los puede marcar a mano. */
export const AUTO_STEPS: readonly DgiiStep[] = ["certificado", "secuencias"];

export const isManualStep = (value: unknown): value is DgiiStep => (DGII_STEPS as readonly unknown[]).includes(value) && !AUTO_STEPS.includes(value as DgiiStep);

/** Respuesta de GET y PUT /api/fiscal/onboarding (solo dueño y administrador). */
export type DgiiProgress = {
  /** false: la facturación fiscal no está activa en la base de datos. */
  available: boolean;
  done: Record<DgiiStep, boolean>;
  completed: number;
  total: number;
};
