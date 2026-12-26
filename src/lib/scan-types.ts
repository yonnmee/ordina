// Tipos compartidos entre el servidor y la interfaz para la lectura de documentos (OCR).

/** Sección que recibe el documento leído. */
export const SCAN_TARGETS = ["catalog", "expense", "inventory"] as const;
export type ScanTarget = (typeof SCAN_TARGETS)[number];

export function isScanTarget(value: unknown): value is ScanTarget {
  return typeof value === "string" && (SCAN_TARGETS as readonly string[]).includes(value);
}

export const SCAN_TARGET_LABEL: Record<ScanTarget, string> = {
  catalog: "Catálogo",
  expense: "Gastos",
  inventory: "Inventario",
};

/** Tipos de archivo que se aceptan (las fotos del teléfono se convierten a JPEG antes de subir). */
export const SCAN_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"] as const;
export type ScanMimeType = (typeof SCAN_MIME_TYPES)[number];
/** Límite por archivo: las fotos se achican en el navegador, así la subida es rápida en datos móviles. */
export const SCAN_MAX_BYTES = 4 * 1024 * 1024;

/** Unidades de inventario que entiende Ordina. */
export const INVENTORY_UNITS = ["lb", "kg", "l", "unit", "oz", "g"] as const;
export type InventoryUnit = (typeof INVENTORY_UNITS)[number];

export type CatalogScanItem = {
  name: string;
  category: string | null;
  sku: string | null;
  price_cents: number | null;
};

export type ExpenseScan = {
  supplier: string | null;
  date: string | null;
  invoice_number: string | null;
  description: string;
  total_cents: number | null;
  /** id de una categoría de gasto activa del negocio, si el documento encaja en alguna. */
  category_id: string | null;
};

export type InventoryScanLine = {
  name: string;
  qty: number | null; // centésimas
  unit: InventoryUnit | null;
  unit_cost_cents: number | null;
  /** id del insumo existente que corresponde a esta línea, si hay uno. */
  match_id: string | null;
};

export type ScanResult =
  | { target: "catalog"; supplier: string | null; items: CatalogScanItem[]; warnings: string[] }
  | ({ target: "expense"; warnings: string[] } & ExpenseScan)
  | { target: "inventory"; supplier: string | null; date: string | null; invoice_number: string | null; lines: InventoryScanLine[]; warnings: string[] };

export type ScanStatus = "waiting" | "processing" | "done" | "failed" | "expired";

export type ScanSessionState = {
  id: string;
  target: ScanTarget;
  status: ScanStatus;
  file_name: string | null;
  error: string | null;
  result: ScanResult | null;
  expires_at: string;
};
