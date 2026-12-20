export const CHANNELS = ["counter", "whatsapp"] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_LABEL: Record<Channel, string> = {
  counter: "Mostrador",
  whatsapp: "WhatsApp",
};

export const SALE_STATUS_LABEL = { paid: "Pagada", voided: "Anulada" } as const;

export const PAYMENT_SOURCES = ["cash_drawer", "transfer"] as const;
export type PaymentSource = (typeof PAYMENT_SOURCES)[number];
export const PAYMENT_SOURCE_LABEL: Record<PaymentSource, string> = {
  cash_drawer: "Caja",
  transfer: "Transferencia",
};

export const EXPENSE_STATUS_LABEL = { active: "Activo", voided: "Anulado" } as const;

export function categoryLabel(category: string): string {
  const clean = category.trim();
  return clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : clean;
}
