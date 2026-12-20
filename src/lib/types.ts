import type { Channel, PaymentSource } from "./labels";

export type CategoryKind = "product" | "expense";

export type Category = { id: string; name: string; is_active: boolean; usage_count: number };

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
  sales_cash_cents: number;
  sales_transfer_cents: number;
  sales_total_cents: number;
  sales_count: number;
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
  category: string;
  category_name: string;
  price_cents: number;
  is_active: boolean;
  updated_at: string;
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
  total_cents: number;
  status: "paid" | "voided";
  void_reason: string | null;
  note: string | null;
  created_at: string;
  items: SaleItem[];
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

export type Report = {
  shift: Shift;
  channel: Channel | null;
  totals: ShiftTotals;
  filtered_sales: { cash_cents: number; transfer_cents: number; total_cents: number; count: number };
  closing: ShiftClosing | null;
  by_channel: { channel: Channel; count: number; cash_cents: number; transfer_cents: number; total_cents: number }[];
  by_category: { category: string; category_name: string; payment_source: PaymentSource; count: number; total_cents: number }[];
  top_products: { item_name: string; units: number; total_cents: number }[];
  hourly: { hour: number; sales_cents: number; expenses_cents: number }[];
};
