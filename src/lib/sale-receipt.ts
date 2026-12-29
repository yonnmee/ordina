// Recibo simple de una venta sin comprobante fiscal. Funciones puras: el mismo contenido sale impreso y como texto de WhatsApp.
import type { Block } from "./fiscal/documents";
import { appOrderReference, formatOrderNumber, PAYMENT_METHOD_LABEL, type PaymentMethod } from "./labels.ts";
import { formatRD } from "./money.ts";
import { formatDateTimeShort } from "./time.ts";
import type { Sale } from "./types";

export type SaleReceiptData = {
  business: { name: string; phone: string | null; address: string | null; currency_symbol: string };
  footer: string | null;
  sale: Pick<
    Sale,
    "id" | "status" | "created_at" | "customer_name" | "cash_cents" | "transfer_cents" | "card_cents" | "prepaid_cash_cents" | "prepaid_transfer_cents" | "total_cents" | "discount_cents" | "discount_percent"
  > & { items: Pick<Sale["items"][number], "item_name" | "quantity" | "unit_price_cents" | "line_total_cents">[] };
  /** Pedido que se cobró con esta venta, si vino de uno. */
  order: { id: string; channel: string; order_number: number | null; customer_name: string; deposits: { method: PaymentMethod | null; amount_cents: number; created_at: string }[] } | null;
};

/** Referencia corta de la venta: los primeros 6 caracteres de su id. */
export const saleReference = (saleId: string) => saleId.replace(/-/g, "").slice(0, 6).toUpperCase();

/** Cómo se pagó, línea por línea: cada abono con su fecha y después el resto. Siempre suma el total. */
export function receiptPayments({ sale, order }: Pick<SaleReceiptData, "sale" | "order">): { label: string; cents: number }[] {
  const prepaid = sale.prepaid_cash_cents + sale.prepaid_transfer_cents;
  const deposits = prepaid > 0 ? (order?.deposits ?? []) : [];
  // Si los abonos cambiaron después (venta anulada y pedido corregido), vale lo que guardó la venta.
  const detailed = deposits.reduce((s, d) => s + d.amount_cents, 0) === prepaid;
  const lines = detailed
    ? deposits.map((d) => ({ label: `Abono ${formatDateTimeShort(d.created_at).slice(0, 10)}${d.method ? ` · ${PAYMENT_METHOD_LABEL[d.method]}` : ""}`, cents: d.amount_cents }))
    : [{ label: "Abono anterior", cents: prepaid }];
  const cash = sale.cash_cents - sale.prepaid_cash_cents;
  const other = sale.transfer_cents - sale.prepaid_transfer_cents;
  const card = Math.min(other, Math.max(0, sale.card_cents - (detailed ? deposits.reduce((s, d) => (d.method === "tarjeta" ? s + d.amount_cents : s), 0) : 0)));
  return [...lines, { label: "Efectivo", cents: cash }, { label: "Tarjeta", cents: card }, { label: "Transferencia", cents: other - card }].filter((l) => l.cents > 0);
}

function heading({ sale, order }: SaleReceiptData): { number: string; customer: string | null } {
  const number = !order ? saleReference(sale.id) : order.order_number !== null ? formatOrderNumber(order.order_number) : order.channel === "app" ? appOrderReference(order.id) : saleReference(sale.id);
  return { number, customer: sale.customer_name ?? order?.customer_name ?? null };
}

const NOT_FISCAL = "Este recibo no es un comprobante fiscal.";

export function saleReceiptBlocks(data: SaleReceiptData): Block[] {
  const { business, sale } = data;
  const money = (cents: number) => formatRD(cents, business.currency_symbol);
  const { number, customer } = heading(data);
  const blocks: (Block | false)[] = [
    { type: "title", text: business.name },
    !!business.address && { type: "center", text: business.address },
    !!business.phone && { type: "center", text: `Tel.: ${business.phone}` },
    { type: "line" },
    { type: "row", left: "RECIBO", right: `No. ${number}`, strong: true },
    { type: "row", left: "Fecha:", right: formatDateTimeShort(sale.created_at) },
    !!customer && { type: "text", text: `Cliente: ${customer}` },
    { type: "line" },
    ...sale.items.flatMap((i): Block[] => [
      { type: "row", left: i.item_name, right: money(i.line_total_cents) },
      ...(i.quantity === 1 ? [] : [{ type: "small", text: `${i.quantity} × ${money(i.unit_price_cents)}` } as Block]),
    ]),
    { type: "line" },
    sale.discount_cents > 0 && { type: "row", left: "Subtotal", right: money(sale.total_cents + sale.discount_cents) },
    sale.discount_cents > 0 && { type: "row", left: `Descuento (${sale.discount_percent} %)`, right: money(-sale.discount_cents) },
    { type: "row", left: "TOTAL", right: money(sale.total_cents), strong: true },
    ...receiptPayments(data).map((p): Block => ({ type: "row", left: p.label, right: money(p.cents) })),
    sale.status === "voided" && { type: "strong", text: "*** VENTA ANULADA ***" },
    { type: "line" },
    !!data.footer && { type: "center", text: data.footer },
    { type: "center", text: NOT_FISCAL },
  ];
  return blocks.filter((b): b is Block => !!b);
}

/** El mismo recibo como mensaje de WhatsApp. */
export function saleReceiptText(data: SaleReceiptData): string {
  const { business, sale } = data;
  const money = (cents: number) => formatRD(cents, business.currency_symbol);
  const { number, customer } = heading(data);
  return [
    `*${business.name}*`,
    `Recibo No. ${number}`,
    formatDateTimeShort(sale.created_at),
    customer && `Cliente: ${customer}`,
    "",
    ...sale.items.map((i) => `${i.quantity} × ${i.item_name}: ${money(i.line_total_cents)}`),
    "",
    sale.discount_cents > 0 && `Descuento (${sale.discount_percent} %): ${money(-sale.discount_cents)}`,
    `*Total: ${money(sale.total_cents)}*`,
    ...receiptPayments(data).map((p) => `${p.label}: ${money(p.cents)}`),
    sale.status === "voided" && "*VENTA ANULADA*",
    "",
    data.footer,
    `_${NOT_FISCAL}_`,
  ]
    .filter((l): l is string => typeof l === "string")
    .join("\n");
}

/** Teléfono como lo pide wa.me (solo dígitos, con código de país), o null si no alcanza. Diez dígitos son de RD o EE. UU.: llevan 1. */
export function whatsappNumber(raw: string): string | null {
  const digits = raw.replace(/\D/g, "").replace(/^00/, "");
  if (digits.length === 10) return `1${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : null;
}

/** Enlace que abre WhatsApp con el mensaje escrito; sin número, WhatsApp deja elegir el contacto. No envía nada solo. */
export const whatsappLink = (number: string | null, message: string) => `https://wa.me/${number ?? ""}?text=${encodeURIComponent(message)}`;
