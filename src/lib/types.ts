import type { DgiiStatus } from "./fiscal/types";
import type { Channel, MovementType, OrderStatus, PaymentMethod, PaymentSource } from "./labels";

export type CategoryKind = "product" | "expense";

export type Category = {
  id: string;
  name: string;
  is_active: boolean;
  usage_count: number;
  /** Solo en gastos: compra de insumos (ya va en el costo de lo vendido, así que no se resta de la ganancia). */
  is_supply?: boolean;
};

export type Shift = {
  id: string;
  business_date: string;
  opened_by: string;
  opened_at: string;
  opening_cash_cents: number;
  status: "open" | "closed";
};

export type ShiftTotals = {
  opening_cash_cents: number;
  /** Efectivo que entró en el turno por ventas, sin lo que ya se había recibido como abono. */
  sales_cash_cents: number;
  sales_transfer_cents: number;
  /** Parte de las ventas que ya se había recibido antes como abono: sales_total = cash + transfer + prepaid. */
  sales_prepaid_cents: number;
  sales_total_cents: number;
  sales_count: number;
  /** Abonos recibidos menos abonos devueltos en el turno (puede ser negativo). No son ventas todavía. */
  deposits_cash_cents: number;
  deposits_transfer_cents: number;
  expenses_cash_cents: number;
  expenses_transfer_cents: number;
  expenses_total_cents: number;
  expected_cash_cents: number;
  net_balance_cents: number;
};

export type ShiftClosing = {
  id: string;
  shift_id: string;
  closed_by: string;
  closed_at: string;
  sales_cash_cents: number;
  sales_transfer_cents: number;
  deposits_cash_cents: number;
  deposits_transfer_cents: number;
  expenses_cash_cents: number;
  expenses_transfer_cents: number;
  expected_cash_cents: number;
  counted_cash_cents: number;
  difference_cents: number;
  closing_note: string | null;
};

export type CatalogItem = {
  id: string;
  name: string;
  sku: string | null;
  category: string;
  category_name: string;
  price_cents: number;
  /** ITBIS del producto: 1 = 18 %, 2 = 16 %, 3 = 0 %, 4 = exento. El precio lo incluye. */
  billing_indicator: 1 | 2 | 3 | 4;
  is_active: boolean;
  updated_at: string;
  /** Costo y receta. Solo llega a dueños y administradores, en CATÁLOGO. */
  costs?: ProductCosts;
};

/** Un insumo de la receta: qty (en centésimas) alcanza para recipe_yield unidades del producto. */
export type RecipeLine = { inventory_item_id: string; name: string; unit: string; qty: number; unit_cost_cents: number | null };

export type ProductCosts = {
  /** El que se usa: el escrito a mano o, si no hay, el de la receta. Null = falta. */
  cost_cents: number | null;
  manual_cost_cents: number | null;
  recipe_cost_cents: number | null;
  recipe_yield: number;
  recipe: RecipeLine[];
};

/** Ganancia de un período (ver summarizeProfit en costs.ts). Con complete = false todavía no se debe mostrar como ganancia. */
export type ProfitSummary = {
  complete: boolean;
  cost_cents: number;
  supply_expenses_cents: number;
  profit_cents: number;
  /** Productos vendidos a los que les falta el costo. */
  missing_products: string[];
  /** Vendido en productos libres, que no llevan costo. */
  free_sales_cents: number;
};

export type SaleItem = {
  id: string;
  catalog_item_id: string | null;
  item_name: string;
  unit_price_cents: number;
  quantity: number;
  line_total_cents: number;
};

export type Sale = {
  id: string;
  shift_id: string;
  channel: Channel;
  cash_cents: number;
  transfer_cents: number;
  /** Parte de transfer_cents cobrada con tarjeta. */
  card_cents: number;
  /** Parte de cash_cents y de transfer_cents que ya había entrado antes como abono del pedido. */
  prepaid_cash_cents: number;
  prepaid_transfer_cents: number;
  total_cents: number;
  status: "paid" | "voided";
  void_reason: string | null;
  note: string | null;
  /** Banco que recibió la parte en transferencia (id de bank_accounts), si se anotó. */
  transfer_bank: string | null;
  /** Descuento aplicado: total_cents ya lo tiene restado (subtotal = total_cents + discount_cents). */
  discount_percent: number;
  discount_cents: number;
  /** true si el descuento pasó de 5 % y lo autorizó el admin con su contraseña. */
  discount_authorized: boolean;
  /** Cliente de la venta: obligatorio en Mostrador desde la migración 010; null en ventas viejas y en las de pedidos. */
  customer_name: string | null;
  created_at: string;
  items: SaleItem[];
  /** Comprobante fiscal más reciente de la venta, si tiene. */
  receipt: { id: string; ncf: string; label: string; status: "ISSUED" | "VOIDED"; dgii_status: DgiiStatus } | null;
};

/** Fila de "ventas recientes" (GET /api/sales/recent). */
export type RecentSale = Pick<Sale, "id" | "customer_name" | "total_cents" | "status" | "created_at" | "channel"> & {
  /** Comprobante fiscal más reciente de la venta, si tiene. */
  ncf: string | null;
};

export type BankAccount = {
  id: string;
  bank_name: string;
  account_holder: string | null;
  account_number: string | null;
  account_type: string | null;
  holder_id: string | null;
  is_active: boolean;
};

export type Expense = {
  id: string;
  shift_id: string;
  category: string;
  category_name: string;
  payment_source: PaymentSource;
  amount_cents: number;
  description: string;
  status: "active" | "voided";
  void_reason: string | null;
  created_at: string;
};

/** Totales de varios turnos. Sin fondo ni efectivo esperado: sumar la caja de turnos distintos no dice nada. */
export type PeriodTotals = Omit<ShiftTotals, "opening_cash_cents" | "expected_cash_cents">;

/** Lo que comparten el reporte de un turno y el de un rango de fechas. */
type ReportData = {
  channel: Channel | null;
  /** Ganancia de todos los canales; null si el negocio las calcula como ventas menos gastos. */
  profit: ProfitSummary | null;
  filtered_sales: { cash_cents: number; transfer_cents: number; total_cents: number; count: number };
  by_channel: { channel: Channel; count: number; cash_cents: number; transfer_cents: number; prepaid_cents: number; total_cents: number }[];
  by_category: { category: string; category_name: string; payment_source: PaymentSource; count: number; total_cents: number }[];
  top_products: { item_name: string; units: number; total_cents: number }[];
  /** Ventas pagadas con cliente anotado (las de VENTA; las de pedidos no llevan cliente), por nombre. */
  top_customers: { name: string; total_cents: number }[];
  hourly: { hour: number; sales_cents: number; expenses_cents: number }[];
};

export type ShiftReport = ReportData & {
  kind: "shift";
  shift: Shift;
  totals: ShiftTotals;
  closing: ShiftClosing | null;
};

export type RangeReport = ReportData & {
  kind: "range";
  from: string;
  to: string;
  totals: PeriodTotals;
  /** Turnos con fecha de negocio dentro del rango, del más viejo al más nuevo. */
  shifts: (Shift & { totals: ShiftTotals; closing: ShiftClosing | null })[];
  /** Un punto por fecha de negocio con turnos. */
  daily: { date: string; sales_cents: number; expenses_cents: number }[];
};

export type Report = ShiftReport | RangeReport;

export type OrderItem = {
  id: string;
  catalog_item_id: string | null;
  item_name: string;
  qty: number;
  unit_price_cents: number;
};

/** Abono vigente de un pedido. Sin método ni turno: se anotó antes de que los abonos entraran a la caja. */
export type OrderDeposit = {
  id: string;
  method: PaymentMethod | null;
  amount_cents: number;
  created_at: string;
  /** Todavía se puede anular: su turno sigue abierto, o es de antes y no tiene turno. */
  can_void: boolean;
};

/** Abono recibido o devuelto en un turno, para TRANSACCIONES e INICIO. */
export type DepositMovement = {
  id: string;
  kind: "deposit" | "refund";
  method: PaymentMethod | null;
  amount_cents: number;
  transfer_bank: string | null;
  voided: boolean;
  customer_name: string;
  order_number: number | null;
  created_at: string;
};

export type Order = {
  id: string;
  channel: Channel;
  customer_name: string;
  customer_phone: string | null;
  scheduled_for: string | null;
  status: OrderStatus;
  total_cents: number;
  /** Suma de los abonos vigentes. */
  deposit_cents: number;
  deposits: OrderDeposit[];
  sale_id: string | null;
  /** Estado de la venta vinculada (si la hay): 'paid' o 'voided'. */
  sale_status: "paid" | "voided" | null;
  notes: string | null;
  /** Quién recibió el pedido. */
  taken_by: string | null;
  /** Solo pedidos de la app web: identificador de la app y datos de entrega y pago. */
  external_order_id: string | null;
  fulfillment: "recoger" | "delivery" | null;
  delivery_address: string | null;
  /** Método de pago: el que eligió el cliente en la app o el que se anotó en PEDIDOS. */
  payment_method: "efectivo" | "tarjeta" | "transferencia" | null;
  /** Pagado: con venta pagada ligada, o anotado como pagado sin venta (pedidos de antes con "Ya cobrado"). */
  paid: boolean;
  paid_at: string | null;
  cash_tendered_cents: number | null;
  /** Número de orden corto (124 → "000124"); null en pedidos de antes de la migración 007. */
  order_number: number | null;
  /** Cuándo se marcó como entregado (null si aún no, o si es de antes de la migración 007). */
  delivered_at: string | null;
  created_at: string;
  items: OrderItem[];
};

/** Cantidades en centésimas (DECIMAL(10,2) × 100). */
export type InventoryItem = {
  id: string;
  name: string;
  unit: string;
  stock_qty: number;
  min_stock_qty: number;
  /** Último costo por unidad, si se conoce. */
  unit_cost_cents: number | null;
  status: "active" | "inactive";
  updated_at: string;
};

export type InventoryMovement = {
  id: string;
  inventory_item_id: string;
  item_name: string;
  unit: string;
  movement_type: MovementType;
  qty_delta: number;
  unit_cost_cents: number | null;
  notes: string | null;
  created_at: string;
};
