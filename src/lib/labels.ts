export const CHANNELS = ["counter", "whatsapp", "app"] as const;
export type Channel = (typeof CHANNELS)[number];
/** Canales que se eligen a mano en VENTA y en "+ Nuevo pedido". 'app' solo llega desde la app web. */
export const MANUAL_CHANNELS = ["counter", "whatsapp"] as const;
export type ManualChannel = (typeof MANUAL_CHANNELS)[number];
export const CHANNEL_LABEL: Record<Channel, string> = {
  counter: "Mostrador",
  whatsapp: "WhatsApp",
  app: "App",
};

export const FULFILLMENT_LABEL: Record<string, string> = { recoger: "Recoger en el local", delivery: "Delivery" };
export const PAYMENT_METHOD_LABEL: Record<string, string> = { efectivo: "Efectivo", transferencia: "Transferencia" };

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

export const ORDER_STATUSES = ["pending", "preparing", "ready", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Pendiente",
  preparing: "Preparando",
  ready: "Listo",
  delivered: "Entregado",
  cancelled: "Cancelado",
};
/** Siguiente paso de cada estado activo (pending → preparing → ready → delivered). */
export const NEXT_ORDER_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  pending: "preparing",
  preparing: "ready",
  ready: "delivered",
};
export const NEXT_ORDER_ACTION: Partial<Record<OrderStatus, string>> = {
  pending: "Preparar",
  preparing: "Marcar listo",
  ready: "Entregar",
};
export const ACTIVE_ORDER_STATUSES: OrderStatus[] = ["pending", "preparing", "ready"];

export const MOVEMENT_TYPES = ["purchase", "sale", "waste", "adjustment"] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];
export const MOVEMENT_LABEL: Record<MovementType, string> = {
  purchase: "Entrada",
  sale: "Venta",
  waste: "Salida",
  adjustment: "Conteo físico",
};

const UNIT_LABEL: Record<string, string> = { unit: "unid.", l: "L", lb: "lb", kg: "kg", g: "g", ml: "ml", oz: "oz" };
export function unitLabel(unit: string): string {
  return UNIT_LABEL[unit.trim().toLowerCase()] ?? unit;
}

/** Referencia corta que ve el cliente en WhatsApp y el equipo en PEDIDOS (por ejemplo, "A-3F9C2B"). */
export function appOrderReference(orderId: string): string {
  return `A-${orderId.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

/** 124 → "000124" */
export function formatOrderNumber(n: number): string {
  return String(n).padStart(6, "0");
}
