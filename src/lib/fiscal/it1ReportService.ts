// Reporte de apoyo para el IT-1 y su Anexo A. Cálculo puro: la lectura de la base está en it1Data.ts.
// Las casillas citadas son las del formulario IT-1-2018 y su Anexo A (instructivo de la DGII).
import { ITBIS_REFUND_DAYS } from "./rules.ts";
import { NO_PAYMENTS, PAYMENT_KEYS, type Payments, RECEIPT_KINDS, type ReceiptKind } from "./types.ts";

export type It1Sale = {
  kind: ReceiptKind;
  series: "B" | "E";
  taxed18_cents: number;
  taxed16_cents: number;
  taxed0_cents: number;
  exempt_cents: number;
  itbis18_cents: number;
  itbis16_cents: number;
  total_cents: number;
  itbis_withheld_cents: number;
  itbis_refundable: boolean;
  payments: Payments;
};

export type It1Purchase = {
  ncf: string;
  is_credit_note: boolean;
  itbis_cents: number;
  itbis_withheld_cents: number;
  itbis_to_cost_cents: number;
  itbis_proportional_cents: number;
};

export type It1Adjustments = {
  /** Saldo a favor que quedó del mes anterior. */
  previous_credit_cents: number;
  /** ITBIS retenido por las compañías de tarjetas (Norma General 08-04). */
  card_withholding_cents: number;
  other_payments_cents: number;
  /** ITBIS pagado en Aduanas. */
  import_itbis_cents: number;
};
export const NO_ADJUSTMENTS: It1Adjustments = { previous_credit_cents: 0, card_withholding_cents: 0, other_payments_cents: 0, import_itbis_cents: 0 };

type Money = { taxed18_cents: number; taxed16_cents: number; taxed0_cents: number; exempt_cents: number; itbis18_cents: number; itbis16_cents: number; total_cents: number };
export type KindTotals = Money & { kind: ReceiptKind; label: string; types: string; count: number; net_cents: number; sign: 1 | -1 };

export type It1Report = {
  period: string;
  by_kind: KindTotals[];
  /** Facturas − notas de crédito + notas de débito. */
  net: Money & { net_cents: number };
  payments: { gross: Payments; credit_notes: Payments; net: Payments };
  settlement: {
    /** IT-1 casilla 1. */
    total_operations_cents: number;
    /** Exento, incluida la tasa cero. */
    non_taxed_cents: number;
    /** Casilla 11 y 12. */
    taxed18_cents: number;
    taxed16_cents: number;
    /** Casillas 16, 17 y 21. */
    itbis18_cents: number;
    itbis16_cents: number;
    itbis_sales_cents: number;
    /** Notas de crédito de más de 30 días: rebajan la venta, no el ITBIS (Anexo A, casilla 43). */
    late_credit_notes_cents: number;
    /** ITBIS de compras. */
    itbis_purchases_cents: number;
    itbis_to_cost_cents: number;
    itbis_proportional_cents: number;
    proportional_coefficient: number;
    itbis_import_cents: number;
    itbis_deductible_cents: number;
    /** Casilla 26 o 27, según el signo. */
    itbis_payable_cents: number;
    itbis_credit_cents: number;
    previous_credit_cents: number;
    withheld_by_customers_cents: number;
    withheld_by_cards_cents: number;
    other_payments_cents: number;
    /** Casilla 33 o 34, según el signo. */
    difference_payable_cents: number;
    new_credit_cents: number;
    /** ITBIS que el negocio retuvo a proveedores: se paga aparte, no entra en esta cuenta. */
    withheld_to_suppliers_cents: number;
  };
  notes: string[];
};

const MONEY_KEYS = ["taxed18_cents", "taxed16_cents", "taxed0_cents", "exempt_cents", "itbis18_cents", "itbis16_cents", "total_cents"] as const;
const REPORT_KINDS: ReceiptKind[] = ["CREDITO_FISCAL", "CONSUMO", "REGIMENES_ESPECIALES", "GUBERNAMENTAL", "NOTA_DEBITO", "NOTA_CREDITO"];

export function buildIt1(period: string, sales: It1Sale[], purchases: It1Purchase[], adj: It1Adjustments): It1Report {
  const empty = (): Money => ({ taxed18_cents: 0, taxed16_cents: 0, taxed0_cents: 0, exempt_cents: 0, itbis18_cents: 0, itbis16_cents: 0, total_cents: 0 });
  const base = (m: Money) => m.taxed18_cents + m.taxed16_cents + m.taxed0_cents + m.exempt_cents;
  const byKind: KindTotals[] = REPORT_KINDS.map((kind) => {
    const list = sales.filter((s) => s.kind === kind);
    const sums = empty();
    for (const s of list) for (const k of MONEY_KEYS) sums[k] += s[k];
    return {
      kind,
      label: RECEIPT_KINDS[kind].label,
      types: `B${RECEIPT_KINDS[kind].B} / E${RECEIPT_KINDS[kind].E}`,
      count: list.length,
      ...sums,
      net_cents: base(sums),
      sign: kind === "NOTA_CREDITO" ? -1 : 1,
    };
  });
  const net = empty();
  for (const k of byKind) for (const key of MONEY_KEYS) net[key] += k.sign * k[key];

  const gross = { ...NO_PAYMENTS };
  const credits = { ...NO_PAYMENTS };
  for (const s of sales) for (const k of PAYMENT_KEYS) (s.kind === "NOTA_CREDITO" ? credits : gross)[k] += s.payments[k];
  const netPayments = Object.fromEntries(PAYMENT_KEYS.map((k) => [k, gross[k] - credits[k]])) as Payments;

  const purchase = (key: "itbis_cents" | "itbis_withheld_cents" | "itbis_to_cost_cents" | "itbis_proportional_cents") =>
    purchases.reduce((sum, p) => sum + (p.is_credit_note ? -p[key] : p[key]), 0);
  const total = base(net);
  const nonTaxed = net.exempt_cents + net.taxed0_cents;
  const proportional = purchase("itbis_proportional_cents");
  // Anexo A, casilla 54: ventas gravadas (con tasa cero) ÷ total de operaciones.
  const coefficient = total > 0 ? Math.min(1, Math.max(0, (total - net.exempt_cents) / total)) : 0;
  const itbisPurchases = purchase("itbis_cents");
  const toCost = purchase("itbis_to_cost_cents");
  const deductible = itbisPurchases - toCost - proportional + Math.round(proportional * coefficient) + adj.import_itbis_cents;
  const itbisSales = net.itbis18_cents + net.itbis16_cents;
  const balance = itbisSales - deductible;
  const withheld = sales.reduce((sum, s) => sum + (s.kind === "NOTA_CREDITO" ? -s.itbis_withheld_cents : s.itbis_withheld_cents), 0);
  const difference = balance - adj.previous_credit_cents - withheld - adj.card_withholding_cents - adj.other_payments_cents;
  const late = sales.filter((s) => s.kind === "NOTA_CREDITO" && !s.itbis_refundable).reduce((sum, s) => sum + s.total_cents, 0);

  const notes = [
    "Cálculo preliminar de apoyo: revísalo con tu contador antes de presentar el IT-1. No incluye recargos, multas ni operaciones fuera de Ordina.",
  ];
  if (late > 0) notes.push(`Las notas de crédito con más de ${ITBIS_REFUND_DAYS} días rebajan la venta, pero no el ITBIS.`);
  if (proportional !== 0) notes.push("El ITBIS sujeto a proporcionalidad se multiplicó por el coeficiente de ventas gravadas de este mes (art. 349).");
  return {
    period,
    by_kind: byKind,
    net: { ...net, net_cents: total },
    payments: { gross, credit_notes: credits, net: netPayments },
    settlement: {
      total_operations_cents: total,
      non_taxed_cents: nonTaxed,
      taxed18_cents: net.taxed18_cents,
      taxed16_cents: net.taxed16_cents,
      itbis18_cents: net.itbis18_cents,
      itbis16_cents: net.itbis16_cents,
      itbis_sales_cents: itbisSales,
      late_credit_notes_cents: late,
      itbis_purchases_cents: itbisPurchases,
      itbis_to_cost_cents: toCost,
      itbis_proportional_cents: proportional,
      proportional_coefficient: Math.round(coefficient * 10_000) / 10_000,
      itbis_import_cents: adj.import_itbis_cents,
      itbis_deductible_cents: deductible,
      itbis_payable_cents: Math.max(0, balance),
      itbis_credit_cents: Math.max(0, -balance),
      previous_credit_cents: adj.previous_credit_cents,
      withheld_by_customers_cents: withheld,
      withheld_by_cards_cents: adj.card_withholding_cents,
      other_payments_cents: adj.other_payments_cents,
      difference_payable_cents: Math.max(0, difference),
      new_credit_cents: Math.max(0, -difference),
      withheld_to_suppliers_cents: purchase("itbis_withheld_cents"),
    },
    notes,
  };
}

/** Líneas de la liquidación, en orden: las comparten la pantalla, el Excel y el PDF. `box` es la casilla del IT-1 (A = Anexo A). */
export function settlementRows(s: It1Report["settlement"]): { label: string; box: string; cents: number; strong?: boolean }[] {
  return [
    { label: "Total de operaciones (sin ITBIS)", box: "1", cents: s.total_operations_cents },
    { label: "Operaciones no gravadas", box: "9", cents: s.non_taxed_cents },
    { label: "Operaciones gravadas al 18 %", box: "11", cents: s.taxed18_cents },
    { label: "Operaciones gravadas al 16 %", box: "12", cents: s.taxed16_cents },
    { label: "ITBIS cobrado al 18 %", box: "16", cents: s.itbis18_cents },
    { label: "ITBIS cobrado al 16 %", box: "17", cents: s.itbis16_cents },
    { label: "Total ITBIS cobrado", box: "21", cents: s.itbis_sales_cents, strong: true },
    { label: "ITBIS pagado en compras (606 y e-CF recibidos)", box: "", cents: s.itbis_purchases_cents },
    { label: "ITBIS llevado al costo (no deducible)", box: "A48", cents: s.itbis_to_cost_cents },
    { label: "ITBIS pagado en importaciones", box: "24", cents: s.itbis_import_cents },
    { label: "Total ITBIS deducible", box: "25", cents: s.itbis_deductible_cents, strong: true },
    { label: "Impuesto a pagar", box: "26", cents: s.itbis_payable_cents },
    { label: "Saldo a favor del mes", box: "27", cents: s.itbis_credit_cents },
    { label: "Saldo a favor anterior", box: "29", cents: s.previous_credit_cents },
    { label: "ITBIS retenido por clientes", box: "30", cents: s.withheld_by_customers_cents },
    { label: "ITBIS retenido por tarjetas (NG 08-04)", box: "30", cents: s.withheld_by_cards_cents },
    { label: "Otros pagos a cuenta", box: "31", cents: s.other_payments_cents },
    { label: "Diferencia a pagar", box: "33", cents: s.difference_payable_cents, strong: true },
    { label: "Nuevo saldo a favor", box: "34", cents: s.new_credit_cents, strong: true },
  ];
}
