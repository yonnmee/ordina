import assert from "node:assert/strict";
import { test } from "node:test";
import forge from "node-forge";
import { receiptBlocks, renderHtml, renderPdf } from "../src/lib/fiscal/documents.ts";
import { buildAcecf, buildAnecf, buildE31, buildE32, buildEcf, buildRfce, type EcfDocument, ecfDateTime, qrUrl } from "../src/lib/fiscal/ecfXmlBuilder.ts";
import { readReceivedEcf } from "../src/lib/fiscal/receivedEcf.ts";
import { computeTax } from "../src/lib/fiscal/tax.ts";
import { NO_PAYMENTS } from "../src/lib/fiscal/types.ts";
import { hasValidSignature, openPkcs12, parseXml, securityCode, signXml } from "../src/lib/fiscal/xml-signer.ts";

/** Certificado autofirmado de prueba, hecho en memoria. */
function testPkcs12(password: string, count = 2048): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date(Date.now() - 86_400_000);
  cert.validity.notAfter = new Date(Date.now() + 86_400_000);
  const name = [{ name: "commonName", value: "Prueba" }];
  cert.setSubject(name);
  cert.setIssuer(name);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return Buffer.from(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], password, { count })).getBytes(), "binary");
}
const file = testPkcs12("clave");
const credentials = openPkcs12(file, "clave");

const { lines, totals } = computeTax(
  [
    { item_name: "Empanada de pollo & queso <ñ>", is_service: false, billing_indicator: 1, quantity: 2, unit_price_cents: 5900, discount_cents: 0 },
    { item_name: "Agua", is_service: false, billing_indicator: 4, quantity: 1, unit_price_cents: 2500, discount_cents: 0 },
  ],
  true,
);
const doc: Omit<EcfDocument, "kind"> = {
  encf: "E310000000001",
  sequence_expires_on: "2027-12-31",
  issued_on: "2026-12-26",
  signed_at: "26-12-2026 10:00:00",
  emitter: {
    rnc: "131880738",
    legal_name: "Negocio SRL",
    trade_name: null,
    address: "Calle 1",
    municipality_code: null,
    province_code: null,
    phone: "8095551234",
    email: null,
    economic_activity: null,
  },
  buyer: { tax_id: "401506254", name: "Cliente" },
  income_type: "01",
  payment_term: 1,
  due_on: null,
  payments: { ...NO_PAYMENTS, cash: totals.total_cents },
  prices_include_itbis: true,
  itbis_refundable: true,
  lines: lines.map((l) => ({ ...l, itbis_withheld_cents: 0, isr_withheld_cents: 0 })),
  totals,
  itbis_withheld_cents: 0,
  isr_withheld_cents: 0,
  reference: null,
};

test("E31: orden, montos y texto escapado", () => {
  const xml = buildE31(doc);
  assert.match(xml, /<TipoeCF>31<\/TipoeCF><eNCF>E310000000001<\/eNCF><FechaVencimientoSecuencia>31-12-2027<\/FechaVencimientoSecuencia><IndicadorMontoGravado>1</);
  assert.match(xml, /<MontoGravadoTotal>100.00<\/MontoGravadoTotal><MontoGravadoI1>100.00<\/MontoGravadoI1><MontoExento>25.00<\/MontoExento><ITBIS1>18<\/ITBIS1><TotalITBIS>18.00</);
  assert.match(xml, /<MontoTotal>143.00<\/MontoTotal>/);
  assert.match(xml, /Empanada de pollo &amp; queso &lt;ñ&gt;/);
  assert.doesNotMatch(xml, /<(\w+)><\/\1>/);
  assert.throws(() => buildE31({ ...doc, encf: "E320000000001" }), /no es de tipo 31/);
});

test("E32 y su resumen RFCE", () => {
  const consumer = { ...doc, encf: "E320000000001", buyer: { tax_id: null, name: null } };
  const signed = signXml(buildE32(consumer), credentials);
  assert.doesNotMatch(signed, /FechaVencimientoSecuencia/);
  const code = securityCode(signed);
  const summary = buildRfce({ ...consumer, kind: "CONSUMO" }, code);
  assert.match(summary, new RegExp(`<CodigoSeguridadeCF>${code.replace(/[+/]/g, "\\$&")}</CodigoSeguridadeCF></Encabezado></RFCE>$`));
  assert.doesNotMatch(summary, /DetallesItems|<ITBIS1>/);
  assert.throws(() => buildRfce({ ...doc, kind: "CREDITO_FISCAL" }, code));
});

test("notas y comprobantes exentos", () => {
  const note = { ...doc, kind: "NOTA_CREDITO" as const, encf: "E340000000001", itbis_refundable: false };
  assert.throws(() => buildEcf(note), /modifica/);
  const xml = buildEcf({ ...note, reference: { ncf: "E310000000001", issued_on: "2026-11-01", code: 1, reason: "Devolución" } });
  assert.match(xml, /<IndicadorNotaCredito>1<\/IndicadorNotaCredito>/);
  assert.match(xml, /<NCFModificado>E310000000001<\/NCFModificado><FechaNCFModificado>01-11-2026<\/FechaNCFModificado><CodigoModificacion>1<\/CodigoModificacion><RazonModificacion>Devolución</);
  assert.throws(() => buildEcf({ ...doc, kind: "REGIMENES_ESPECIALES", encf: "E440000000001" }), /exentos/);
});

test("firma, código de seguridad y certificado", () => {
  assert.throws(() => openPkcs12(file, "otra"), /contraseña/);
  const signed = signXml(buildE31(doc), credentials);
  assert.equal(hasValidSignature(signed), true);
  assert.equal(hasValidSignature(signed.replace("143.00", "142.00")), false);
  assert.equal(hasValidSignature(buildE31(doc)), false);
  assert.equal(securityCode(signed).length, 6);
  assert.throws(() => parseXml('<!DOCTYPE a [<!ENTITY x "y">]><a>&x;</a>'), /DOCTYPE/);
});

test("ANECF y ACECF", () => {
  const xml = buildAnecf("131880738", [{ doc_type: "31", from: "E310000000005", to: "E310000000009" }], "26-12-2026 10:00:00");
  assert.match(xml, /<CantidadeNCFAnulados>5</);
  assert.throws(() => buildAnecf("131880738", [{ doc_type: "31", from: "E310000000009", to: "E310000000005" }], ""));
  const approval = { issuer_rnc: "131880738", buyer_rnc: "401506254", encf: "E310000000001", issued_on: "2026-12-26", total_cents: 14300, signed_at: "26-12-2026 10:00:00" };
  assert.match(buildAcecf({ ...approval, approved: true, rejection_reason: null }), /<Estado>1</);
  assert.throws(() => buildAcecf({ ...approval, approved: false, rejection_reason: null }), /motivo/);
});

test("e-CF recibido de un proveedor", () => {
  const signed = signXml(buildE31(doc), credentials);
  const read = readReceivedEcf(signed);
  assert.deepEqual(
    [read.issuer_rnc, read.buyer_rnc, read.encf, read.issued_on, read.goods_cents, read.itbis_cents, read.total_cents, read.signature_valid],
    ["131880738", "401506254", "E310000000001", "2026-12-26", 12500, 1800, 14300, true],
  );
  assert.throws(() => readReceivedEcf("<Otro/>"), /no es un e-CF/);
  assert.throws(() => readReceivedEcf("hola"));
});

test("QR y ticket impreso", async () => {
  const base = { rnc: "131880738", total_cents: 14300, security_code: "a+/b==", buyer_tax_id: null, issued_on: "2026-12-26", signed_at: "26-12-2026 10:00:00" };
  assert.equal(
    qrUrl("TesteCF", { ...base, encf: "E320000000001", is_summary: true }),
    "https://fc.dgii.gov.do/testecf/consultatimbrefc?rncemisor=131880738&encf=E320000000001&montototal=143.00&codigoseguridad=a%2B%2Fb%3D%3D",
  );
  assert.match(qrUrl("Prod", { ...base, encf: "E310000000001", is_summary: false }), /^https:\/\/ecf\.dgii\.gov\.do\/ecf\/consultatimbre\?.*fechafirma=26-12-2026%2010%3A00%3A00/);
  assert.equal(ecfDateTime(new Date("2026-12-26T03:30:00Z")), "25-12-2026 23:30:00");
  const blocks = receiptBlocks(
    { rnc: "131880738", legal_name: "Negocio <SRL>", trade_name: null, fiscal_address: "Calle 1", phone: null },
    {
      ...totals,
      kind: "CONSUMO",
      series: "E",
      ncf: "E320000000001",
      dgii_environment: "TesteCF",
      sequence_expires_on: null,
      issued_on: "2026-12-26",
      party_tax_id: null,
      party_name: null,
      modified_ncf: null,
      modification_reason: null,
      itbis_refundable: true,
      payment_term: 1,
      due_on: null,
      itbis_withheld_cents: 0,
      isr_withheld_cents: 0,
      payments: doc.payments,
      status: "ISSUED",
      is_contingency: false,
      dgii_sent_as: "RFCE",
      security_code: "a+/b==",
      signed_at: base.signed_at,
    },
    lines,
  );
  const html = renderHtml("E320000000001", blocks);
  assert.match(html, /Negocio &#60;SRL&#62;/);
  assert.match(html, /Código de seguridad: a\+\/b==/);
  assert.match(html, /SIN VALIDEZ FISCAL/);
  assert.equal(Buffer.from(await renderPdf("E320000000001", blocks)).subarray(0, 5).toString(), "%PDF-");
});

test("un certificado preparado para tardar se rechaza sin abrirlo", () => {
  const slow = testPkcs12("clave", 60_000);
  const start = Date.now();
  assert.throws(() => openPkcs12(slow, "clave"), /cifrado más pesado/);
  assert.ok(Date.now() - start < 100);
  assert.ok(openPkcs12(testPkcs12("clave", 10_000), "clave").key);
});
