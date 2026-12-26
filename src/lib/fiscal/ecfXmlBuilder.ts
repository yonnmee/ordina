// Constructor de los XML de la DGII: e-CF (31, 32, 33, 34, 41, 43, 44 y 45), RFCE, ANECF y ACECF, versión 1.0.
// El orden de los elementos es el de los XSD oficiales: cambiarlo hace que la DGII rechace el documento.
// Funciones puras: aquí no se firma ni se envía nada.
import { dgiiAmount } from "../dgii.ts";
import type { TaxTotals } from "./tax.ts";
import { PAYMENT_KEYS, type DgiiEnvironment, type PaymentKey, type Payments, type ReceiptKind, RECEIPT_KINDS } from "./types.ts";

export type EcfEmitter = {
  rnc: string;
  legal_name: string;
  trade_name: string | null;
  address: string;
  municipality_code: string | null;
  province_code: string | null;
  phone: string | null;
  email: string | null;
  economic_activity: string | null;
};

export type EcfLine = {
  item_name: string;
  is_service: boolean;
  billing_indicator: number;
  quantity: number;
  unit_price_cents: number;
  discount_cents: number;
  amount_cents: number;
  itbis_withheld_cents: number;
  isr_withheld_cents: number;
};

export type EcfDocument = {
  kind: ReceiptKind;
  encf: string;
  sequence_expires_on: string | null;
  issued_on: string;
  /** "dd-MM-yyyy HH:mm:ss" en hora de Santo Domingo. */
  signed_at: string;
  emitter: EcfEmitter;
  /** Cliente; en Compras (41), el proveedor. */
  buyer: { tax_id: string | null; name: string | null };
  income_type: string;
  payment_term: number;
  due_on: string | null;
  payments: Payments;
  prices_include_itbis: boolean;
  /** Notas de crédito: false si pasaron más de 30 días y ya no se devuelve el ITBIS. */
  itbis_refundable: boolean;
  lines: EcfLine[];
  totals: TaxTotals;
  itbis_withheld_cents: number;
  isr_withheld_cents: number;
  reference: { ncf: string; issued_on: string; code: number; reason: string | null } | null;
};

// ---------- XML ----------

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };

export function escapeXml(value: string): string {
  return value
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

type Value = string | number | null | undefined;

/** <name>valor</name>, o nada si no hay valor: la DGII no acepta etiquetas vacías. */
function tag(name: string, value: Value, max?: number): string {
  if (value === null || value === undefined) return "";
  const clean = String(value).replace(/\s+/g, " ").trim();
  if (clean === "") return "";
  // Se corta por caracteres completos, antes de escapar.
  return `<${name}>${escapeXml(max ? [...clean].slice(0, max).join("").trim() : clean)}</${name}>`;
}

/** <name>…</name> con lo que traigan los hijos, o nada si todos vienen vacíos. */
function group(name: string, ...children: string[]): string {
  const inner = children.join("");
  return inner ? `<${name}>${inner}</${name}>` : "";
}

const document = (root: string, ...children: string[]) => `<?xml version="1.0" encoding="utf-8"?><${root}>${children.join("")}</${root}>`;
const money = (name: string, cents: number) => tag(name, dgiiAmount(cents));

/** "2026-12-26" → "26-12-2026". */
export function ecfDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) throw new Error("Fecha no válida.");
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** Fecha y hora de firma: "26-12-2026 14:05:09", siempre en GMT-4. */
export function ecfDateTime(date: Date): string {
  const local = new Date(date.getTime() - 4 * 3_600_000).toISOString();
  return `${ecfDate(local)} ${local.slice(11, 19)}`;
}

/** 8098132962 u "809 813 2962" → "809-813-2962"; null si no son 10 dígitos. */
export function ecfPhone(phone: string | null): string | null {
  const digits = (phone ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return digits.length === 10 ? `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}` : null;
}

/** FormaPago del e-CF. */
const PAYMENT_CODE: Record<PaymentKey, number> = { cash: 1, transfer: 2, card: 3, credit: 4, gift: 5, barter: 6, other_forms: 8 };

function paymentTable(payments: Payments): string {
  const forms = PAYMENT_KEYS.filter((k) => payments[k] > 0).map((k) =>
    group("FormaDePago", tag("FormaPago", PAYMENT_CODE[k]), money("MontoPago", payments[k])),
  );
  return group("TablaFormasPago", ...forms);
}

/** Montos por tasa. El RFCE no lleva las etiquetas ITBIS1, ITBIS2 e ITBIS3 (la tasa). */
function taxTotals(t: TaxTotals, withRates: boolean): string {
  const has18 = t.taxed18_cents > 0;
  const has16 = t.taxed16_cents > 0;
  const has0 = t.taxed0_cents > 0;
  const taxed = has18 || has16 || has0;
  return [
    taxed ? money("MontoGravadoTotal", t.taxed18_cents + t.taxed16_cents + t.taxed0_cents) : "",
    has18 ? money("MontoGravadoI1", t.taxed18_cents) : "",
    has16 ? money("MontoGravadoI2", t.taxed16_cents) : "",
    has0 ? money("MontoGravadoI3", t.taxed0_cents) : "",
    t.exempt_cents > 0 ? money("MontoExento", t.exempt_cents) : "",
    withRates && has18 ? tag("ITBIS1", 18) : "",
    withRates && has16 ? tag("ITBIS2", 16) : "",
    withRates && has0 ? tag("ITBIS3", 0) : "",
    taxed ? money("TotalITBIS", t.itbis18_cents + t.itbis16_cents) : "",
    has18 ? money("TotalITBIS1", t.itbis18_cents) : "",
    has16 ? money("TotalITBIS2", t.itbis16_cents) : "",
    has0 ? money("TotalITBIS3", 0) : "",
  ].join("");
}

// ---------- e-CF ----------

/** XML del e-CF sin firmar. Sirve para E31, E32, E33, E34, E41, E43, E44 y E45. */
export function buildEcf(doc: EcfDocument): string {
  const type = RECEIPT_KINDS[doc.kind].E;
  if (doc.encf.length !== 13 || doc.encf.slice(1, 3) !== type) throw new Error(`El e-NCF ${doc.encf} no es de tipo ${type}.`);
  const isNote = type === "33" || type === "34";
  const isExempt = type === "43" || type === "44";
  const hasTaxed = doc.totals.taxed18_cents + doc.totals.taxed16_cents + doc.totals.taxed0_cents > 0;
  if (isExempt && hasTaxed) throw new Error("Este tipo de comprobante solo admite montos exentos.");
  if (isNote && !doc.reference) throw new Error("La nota necesita el comprobante que modifica.");

  const idDoc = group(
    "IdDoc",
    tag("TipoeCF", type),
    tag("eNCF", doc.encf),
    // Consumo (32) y nota de crédito (34) no llevan vencimiento de secuencia.
    type !== "32" && type !== "34" && doc.sequence_expires_on ? tag("FechaVencimientoSecuencia", ecfDate(doc.sequence_expires_on)) : "",
    type === "34" ? tag("IndicadorNotaCredito", doc.itbis_refundable ? 0 : 1) : "",
    hasTaxed ? tag("IndicadorMontoGravado", doc.prices_include_itbis ? 1 : 0) : "",
    type !== "41" && type !== "43" ? tag("TipoIngresos", doc.income_type) : "",
    tag("TipoPago", doc.payment_term),
    type !== "43" && doc.payment_term === 2 && doc.due_on ? tag("FechaLimitePago", ecfDate(doc.due_on)) : "",
    type !== "34" && type !== "43" ? paymentTable(doc.payments) : "",
  );

  const e = doc.emitter;
  const emitter = group(
    "Emisor",
    tag("RNCEmisor", e.rnc),
    tag("RazonSocialEmisor", e.legal_name, 150),
    tag("NombreComercial", e.trade_name, 150),
    tag("DireccionEmisor", e.address, 100),
    tag("Municipio", e.municipality_code),
    tag("Provincia", e.province_code),
    group("TablaTelefonoEmisor", tag("TelefonoEmisor", ecfPhone(e.phone))),
    tag("CorreoEmisor", e.email, 80),
    tag("ActividadEconomica", e.economic_activity, 100),
    tag("FechaEmision", ecfDate(doc.issued_on)),
  );

  const buyer = [tag("RNCComprador", doc.buyer.tax_id), tag("RazonSocialComprador", doc.buyer.name, 150)].join("");
  // El XSD del 32 exige el elemento Comprador aunque vaya vacío; en 43 no existe.
  const buyerNode = type === "43" ? "" : buyer ? `<Comprador>${buyer}</Comprador>` : type === "32" ? "<Comprador></Comprador>" : "";

  const totals = group(
    "Totales",
    taxTotals(doc.totals, true),
    money("MontoTotal", doc.totals.total_cents),
    type === "41" ? money("TotalITBISRetenido", doc.itbis_withheld_cents) : "",
    type === "41" && doc.isr_withheld_cents > 0 ? money("TotalISRRetencion", doc.isr_withheld_cents) : "",
  );

  const items = doc.lines.map((l, i) =>
    group(
      "Item",
      tag("NumeroLinea", i + 1),
      tag("IndicadorFacturacion", l.billing_indicator),
      type === "41"
        ? group(
            "Retencion",
            tag("IndicadorAgenteRetencionoPercepcion", 1),
            money("MontoITBISRetenido", l.itbis_withheld_cents),
            l.isr_withheld_cents > 0 ? money("MontoISRRetenido", l.isr_withheld_cents) : "",
          )
        : "",
      tag("NombreItem", l.item_name, 80),
      tag("IndicadorBienoServicio", l.is_service ? 2 : 1),
      [...l.item_name].length > 80 ? tag("DescripcionItem", l.item_name, 1000) : "",
      tag("CantidadItem", l.quantity.toFixed(2)),
      money("PrecioUnitarioItem", l.unit_price_cents),
      type !== "43" && l.discount_cents > 0
        ? money("DescuentoMonto", l.discount_cents) +
            group("TablaSubDescuento", group("SubDescuento", tag("TipoSubDescuento", "$"), money("MontoSubDescuento", l.discount_cents)))
        : "",
      money("MontoItem", l.amount_cents),
    ),
  );

  const reference = doc.reference
    ? group(
        "InformacionReferencia",
        tag("NCFModificado", doc.reference.ncf),
        tag("FechaNCFModificado", ecfDate(doc.reference.issued_on)),
        tag("CodigoModificacion", doc.reference.code),
        // Solo las notas tienen RazonModificacion.
        isNote ? tag("RazonModificacion", doc.reference.reason, 90) : "",
      )
    : "";

  return document(
    "ECF",
    `<Encabezado><Version>1.0</Version>${idDoc}${emitter}${buyerNode}${totals}</Encabezado>`,
    group("DetallesItems", ...items),
    reference,
    tag("FechaHoraFirma", doc.signed_at),
  );
}

export const buildE31 = (doc: Omit<EcfDocument, "kind">) => buildEcf({ ...doc, kind: "CREDITO_FISCAL" });
export const buildE32 = (doc: Omit<EcfDocument, "kind">) => buildEcf({ ...doc, kind: "CONSUMO" });

/** Resumen de Factura de Consumo Electrónica: lo único que se envía de un E32 menor de RD$250,000. */
export function buildRfce(doc: EcfDocument, securityCode: string): string {
  if (doc.kind !== "CONSUMO") throw new Error("El resumen RFCE es solo para facturas de consumo.");
  if ([...securityCode].length !== 6) throw new Error("El código de seguridad debe tener 6 caracteres.");
  const buyer = [tag("RNCComprador", doc.buyer.tax_id), tag("RazonSocialComprador", doc.buyer.name, 150)].join("");
  return document(
    "RFCE",
    `<Encabezado><Version>1.0</Version>${group(
      "IdDoc",
      tag("TipoeCF", "32"),
      tag("eNCF", doc.encf),
      tag("TipoIngresos", doc.income_type),
      tag("TipoPago", doc.payment_term),
      paymentTable(doc.payments),
    )}${group(
      "Emisor",
      tag("RNCEmisor", doc.emitter.rnc),
      tag("RazonSocialEmisor", doc.emitter.legal_name, 150),
      tag("FechaEmision", ecfDate(doc.issued_on)),
    )}<Comprador>${buyer}</Comprador>${group("Totales", taxTotals(doc.totals, false), money("MontoTotal", doc.totals.total_cents))}${tag(
      "CodigoSeguridadeCF",
      securityCode,
    )}</Encabezado>`,
  );
}

// ---------- Anulación de e-NCF (ANECF) ----------

export type EncfRange = { doc_type: string; from: string; to: string };

/** Anula secuencias electrónicas que nunca se enviaron. Un bloque Anulacion por tipo de e-CF. */
export function buildAnecf(rnc: string, ranges: EncfRange[], signedAt: string): string {
  if (ranges.length === 0) throw new Error("No hay secuencias para anular.");
  const size = (r: EncfRange) => {
    const n = Number(r.to.slice(3)) - Number(r.from.slice(3)) + 1;
    if (!(n >= 1) || r.from.slice(0, 3) !== r.to.slice(0, 3) || r.from.slice(1, 3) !== r.doc_type) throw new Error("Rango de e-NCF no válido.");
    return n;
  };
  const byType = new Map<string, EncfRange[]>();
  for (const r of ranges) byType.set(r.doc_type, [...(byType.get(r.doc_type) ?? []), r]);
  const blocks = [...byType].map(([type, list], i) =>
    group(
      "Anulacion",
      tag("NoLinea", i + 1),
      tag("TipoeCF", type),
      group("TablaRangoSecuenciasAnuladaseNCF", ...list.map((r) => group("Secuencias", tag("SecuenciaeNCFDesde", r.from), tag("SecuenciaeNCFHasta", r.to)))),
      tag("CantidadeNCFAnulados", list.reduce((sum, r) => sum + size(r), 0)),
    ),
  );
  return document(
    "ANECF",
    group(
      "Encabezado",
      tag("Version", "1.0"),
      tag("RncEmisor", rnc),
      tag("CantidadeNCFAnulados", ranges.reduce((sum, r) => sum + size(r), 0)),
      tag("FechaHoraAnulacioneNCF", signedAt),
    ),
    group("DetalleAnulacion", ...blocks),
  );
}

// ---------- Aprobación comercial (ACECF) ----------

export type CommercialApproval = {
  issuer_rnc: string;
  buyer_rnc: string;
  encf: string;
  issued_on: string;
  total_cents: number;
  approved: boolean;
  rejection_reason: string | null;
  signed_at: string;
};

export function buildAcecf(a: CommercialApproval): string {
  if (!a.approved && !a.rejection_reason) throw new Error("Escribe el motivo del rechazo.");
  return document(
    "ACECF",
    group(
      "DetalleAprobacionComercial",
      tag("Version", "1.0"),
      tag("RNCEmisor", a.issuer_rnc),
      tag("eNCF", a.encf),
      tag("FechaEmision", ecfDate(a.issued_on)),
      money("MontoTotal", a.total_cents),
      tag("RNCComprador", a.buyer_rnc),
      tag("Estado", a.approved ? 1 : 2),
      a.approved ? "" : tag("DetalleMotivoRechazo", a.rejection_reason, 250),
      tag("FechaHoraAprobacionComercial", a.signed_at),
    ),
  );
}

// ---------- Código QR ----------

/** Ambiente en las direcciones de la DGII. */
export const ENVIRONMENT_PATH: Record<DgiiEnvironment, string> = { TesteCF: "testecf", CerteCF: "certecf", Prod: "ecf" };

/** Dirección que lleva el QR: consulta de timbre completa, o la corta de facturas de consumo enviadas como resumen. */
export function qrUrl(
  environment: DgiiEnvironment,
  r: {
    rnc: string;
    encf: string;
    total_cents: number;
    security_code: string;
    buyer_tax_id: string | null;
    issued_on: string;
    signed_at: string;
    is_summary: boolean;
  },
): string {
  const env = ENVIRONMENT_PATH[environment];
  const query = (pairs: [string, string][]) => pairs.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
  const amount = dgiiAmount(r.total_cents);
  if (r.is_summary) {
    return `https://fc.dgii.gov.do/${env}/consultatimbrefc?${query([
      ["rncemisor", r.rnc],
      ["encf", r.encf],
      ["montototal", amount],
      ["codigoseguridad", r.security_code],
    ])}`;
  }
  const buyer: [string, string][] = r.buyer_tax_id ? [["rnccomprador", r.buyer_tax_id]] : [];
  return `https://ecf.dgii.gov.do/${env}/consultatimbre?${query([
    ["rncemisor", r.rnc],
    ...buyer,
    ["encf", r.encf],
    ["fechaemision", ecfDate(r.issued_on)],
    ["montototal", amount],
    ["fechafirma", r.signed_at],
    ["codigoseguridad", r.security_code],
  ])}`;
}

