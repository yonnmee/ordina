// Lectura de un e-CF recibido de un proveedor. Función pura: no guarda ni envía nada.
import { allocate } from "./tax.ts";
import { hasValidSignature, parseXml } from "./xml-signer.ts";

export type ReceivedEcf = {
  issuer_rnc: string;
  issuer_name: string;
  buyer_rnc: string | null;
  encf: string;
  doc_type: string;
  modified_ncf: string | null;
  issued_on: string;
  goods_cents: number;
  services_cents: number;
  itbis_cents: number;
  selective_tax_cents: number;
  other_taxes_cents: number;
  tip_cents: number;
  total_cents: number;
  signature_valid: boolean;
};

const MONEY = /^\d{1,15}(\.\d{1,2})?$/;

export function readReceivedEcf(xml: string): ReceivedEcf {
  const doc = parseXml(xml);
  const root = doc.documentElement;
  if (root.localName !== "ECF") throw new Error("El archivo no es un e-CF: debe empezar con la etiqueta ECF.");
  const node = (name: string, parent: Element = root) => parent.getElementsByTagName(name)[0] as Element | undefined;
  const value = (name: string, parent?: Element) => node(name, parent)?.textContent?.trim() || null;
  const required = (name: string) => {
    const v = value(name);
    if (!v) throw new Error(`Al e-CF le falta ${name}.`);
    return v;
  };
  const cents = (raw: string | null, name: string) => {
    if (!raw) return 0;
    if (!MONEY.test(raw)) throw new Error(`${name} no es un monto válido.`);
    return Math.round(Number(raw) * 100);
  };

  const encf = required("eNCF").toUpperCase();
  const type = required("TipoeCF");
  if (!/^E\d{12}$/.test(encf) || encf.slice(1, 3) !== type) throw new Error("El e-NCF no es válido o no corresponde a su tipo.");
  const date = /^(\d{2})-(\d{2})-(\d{4})$/.exec(required("FechaEmision"));
  if (!date) throw new Error("FechaEmision no es válida.");
  const issuer = required("RNCEmisor");
  if (!/^(\d{9}|\d{11})$/.test(issuer)) throw new Error("RNCEmisor no es válido.");

  const totals = node("Totales");
  if (!totals) throw new Error("Al e-CF le faltan los totales.");
  const itbis = cents(value("TotalITBIS", totals), "TotalITBIS");
  const total = cents(required("MontoTotal"), "MontoTotal");
  const base = cents(value("MontoGravadoTotal", totals), "MontoGravadoTotal") + cents(value("MontoExento", totals), "MontoExento") + cents(value("MontoNoFacturable", totals), "MontoNoFacturable");

  // Impuestos adicionales: 001 = propina legal; 006 en adelante = selectivos; el resto, otros impuestos y tasas.
  let tip = 0;
  let selective = 0;
  let other = 0;
  for (const tax of Array.from(totals.getElementsByTagName("ImpuestoAdicional"))) {
    const code = value("TipoImpuesto", tax);
    const fixed = cents(value("MontoImpuestoSelectivoConsumoEspecifico", tax), "Impuesto selectivo") + cents(value("MontoImpuestoSelectivoConsumoAdvalorem", tax), "Impuesto selectivo");
    selective += fixed;
    const rest = cents(value("OtrosImpuestosAdicionales", tax), "Otros impuestos");
    if (code === "001") tip += rest;
    else other += rest;
  }

  // Bienes y servicios: lo facturado sin impuestos, repartido según las líneas de cada uno.
  let goodsWeight = 0;
  let servicesWeight = 0;
  for (const item of Array.from(root.getElementsByTagName("Item"))) {
    const amount = cents(value("MontoItem", item), "MontoItem");
    if (value("IndicadorBienoServicio", item) === "2") servicesWeight += amount;
    else goodsWeight += amount;
  }
  const billed = base || total - itbis - tip - selective - other;
  if (billed <= 0) throw new Error("El e-CF no tiene monto facturado.");
  const [goods, services] = goodsWeight + servicesWeight > 0 ? allocate(billed, [goodsWeight, servicesWeight]) : [billed, 0];

  return {
    issuer_rnc: issuer,
    issuer_name: required("RazonSocialEmisor").slice(0, 150),
    buyer_rnc: value("RNCComprador"),
    encf,
    doc_type: type,
    modified_ncf: value("NCFModificado"),
    issued_on: `${date[3]}-${date[2]}-${date[1]}`,
    goods_cents: goods,
    services_cents: services,
    itbis_cents: itbis,
    selective_tax_cents: selective,
    other_taxes_cents: other,
    tip_cents: tip,
    total_cents: total,
    signature_valid: hasValidSignature(xml),
  };
}
