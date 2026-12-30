import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRows, findDate, findInvoiceNumber, findSupplier, findTotal, guessCategory, looksLikeInvoice, matchName, parseAmount, parseInvoiceLines, parseMenu, type VisionPage } from "../src/lib/ocr-text.ts";

/**
 * Imita la respuesta de Vision para un papel escrito en letra de ancho fijo: cada palabra con su caja, los signos
 * separados ("1" "," "250") y, si se pide, la foto girada. "^" al inicio de la línea = letra grande.
 */
function scan(paper: string, degrees = 0, flat = false): ReturnType<typeof buildRows> {
  const a = (degrees * Math.PI) / 180;
  const turn = (x: number, y: number) => ({ x: x * Math.cos(a) - y * Math.sin(a) + 2000, y: x * Math.sin(a) + y * Math.cos(a) + 2000 });
  const words: object[] = [];
  paper.split("\n").forEach((raw, row) => {
    const big = raw.startsWith("^") ? 1.5 : 1;
    const text = big > 1 ? raw.slice(1) : raw;
    for (const m of text.matchAll(/\S+/g)) {
      const parts = m[0].match(/[\p{L}\d]+|[^\p{L}\d]/gu)!;
      let at = m.index;
      parts.forEach((p, i) => {
        const [x0, x1, y0, y1] = [at * 10 * big, (at + p.length) * 10 * big, row * 26, row * 26 + 16 * big];
        at += p.length;
        const mid = turn((x0 + x1) / 2, (y0 + y1) / 2);
        const [w, h] = [(x1 - x0) / 2, (y1 - y0) / 2];
        // flat: la foto está inclinada, pero cada caja viene recta.
        const vertices = flat
          ? [{ x: mid.x - w, y: mid.y - h }, { x: mid.x + w, y: mid.y - h }, { x: mid.x + w, y: mid.y + h }, { x: mid.x - w, y: mid.y + h }]
          : [turn(x0, y0), turn(x1, y0), turn(x1, y1), turn(x0, y1)];
        words.push({
          confidence: 0.97,
          boundingBox: { vertices },
          symbols: [...p].map((s, j) => (i === parts.length - 1 && j === p.length - 1 ? { text: s, property: { detectedBreak: { type: "SPACE" } } } : { text: s })),
        });
      });
    }
  });
  return buildRows([{ width: 4000, height: 4000, blocks: [{ paragraphs: [{ words }] }] } as VisionPage]);
}

const TICKET = `
        SUPERMERCADO BRAVO SA
         RNC 101-12345-6
      AV. WINSTON CHURCHILL 12
         TEL 809-555-1234
FACTURA DE CREDITO FISCAL
NCF: B0100004521
FECHA: 28/12/2026  10:32
CAJERO: MARIA PEREZ
DESCRIPCION         ITBIS     VALOR
2 x 150.00
HARINA BLANQUITA 5LB  54.00   300.00
1 x 1,250.50
QUESO CHEDDAR 5 LB    0.00  1,250.50
FUNDAS PLASTICAS     13.73     90.00
SUBTOTAL                    1,640.50
TOTAL ITBIS                    67.73
TOTAL A PAGAR               1,708.23
EFECTIVO                    2,000.00
CAMBIO                        291.77
GRACIAS POR SU COMPRA`;

const INVOICE = `
Distribuidora La Romana SRL                      Factura de Credito Fiscal Electronica
RNC: 130-55555-1                                 e-NCF: E310000000123
Fecha de emision: 05-12-2026                     Fecha vencimiento: 31-12-2027
Razon social cliente: Empanadas Sandra
Codigo    Descripcion               Cant.   Precio     ITBIS        Total
10023     Harina de trigo 25 lb     3       1,200.00   648.00    4,248.00
10044     Aceite vegetal galon      2         850.00   306.00    2,006.00
10050     Pollo entero              12.5 LB    95.00     0.00    1,187.50
Subtotal gravado                                                 5,300.00
Total ITBIS                                                        954.00
Total                                                            7,441.50`;

test("parseAmount entiende los formatos de aquí", () => {
  assert.equal(parseAmount("RD$1,250.50"), 1250.5);
  assert.equal(parseAmount("1.250,50"), 1250.5);
  assert.equal(parseAmount("1,250"), 1250);
  assert.equal(parseAmount("75,5"), 75.5);
  assert.equal(parseAmount("12/03"), null);
  assert.equal(parseAmount("B01"), null);
});

for (const [angle, flat] of [[0], [4], [-7], [90], [180], [2, true], [-2.5, true]] as [number, boolean?][]) {
  test(`ticket de supermercado, foto a ${angle}°${flat ? " con cajas rectas" : ""}`, () => {
    const { rows } = scan(TICKET, angle, flat);
    assert.equal(findSupplier(rows), "SUPERMERCADO BRAVO SA");
    assert.equal(findDate(rows, "2026-12-30"), "2026-12-28");
    assert.equal(findInvoiceNumber(rows), "B0100004521");
    assert.deepEqual(findTotal(rows), { total: 1708.23, sure: true });
    assert.deepEqual(
      parseInvoiceLines(rows).map((l) => [l.name, l.quantity, l.unitCost]),
      [
        ["HARINA BLANQUITA 5LB", 2, 150],
        ["QUESO CHEDDAR 5 LB", 1, 1250.5],
        ["FUNDAS PLASTICAS", 1, 90],
      ],
    );
  });
}

test("factura electrónica con columnas: cantidad, precio sin ITBIS y unidad", () => {
  const { rows } = scan(INVOICE, 1);
  assert.equal(findSupplier(rows), "Distribuidora La Romana SRL");
  assert.equal(findDate(rows, "2026-12-30"), "2026-12-05");
  assert.equal(findInvoiceNumber(rows), "E310000000123");
  assert.equal(findTotal(rows).total, 7441.5);
  assert.equal(looksLikeInvoice(rows), true);
  assert.deepEqual(
    parseInvoiceLines(rows).map((l) => [l.sku, l.name, l.quantity, l.unit, l.unitCost, l.sure]),
    [
      ["10023", "Harina de trigo 25 lb", 3, null, 1200, true],
      ["10044", "Aceite vegetal galon", 2, null, 850, true],
      ["10050", "Pollo entero", 12.5, "lb", 95, true],
    ],
  );
});

test("recibo a mano: cantidad, producto e importe de la línea", () => {
  const { rows } = scan(`Colmado El Primo\nRecibo No. 0045\n12 de diciembre de 2026\n2 Aceite 700\n10 lb Azucar 400.00\n1 Sal 25\nTotal 1125`);
  assert.equal(findInvoiceNumber(rows), "0045");
  assert.equal(findDate(rows, "2026-12-30"), "2026-12-12");
  assert.equal(findTotal(rows).total, 1125);
  assert.deepEqual(
    parseInvoiceLines(rows).map((l) => [l.name, l.quantity, l.unit, l.unitCost]),
    [
      ["Aceite", 2, null, 350],
      ["Azucar", 10, "lb", 40],
      ["Sal", 1, null, 25],
    ],
  );
});

test("la cantidad debajo del producto también se reconoce", () => {
  const { rows } = scan(`TIENDA X\nREFRESCO COLA 2L        240.00\n3 x 80.00\nSERVILLETAS             110.00\nTOTAL                   350.00`);
  assert.deepEqual(
    parseInvoiceLines(rows).map((l) => [l.name, l.quantity, l.unitCost]),
    [
      ["REFRESCO COLA 2L", 3, 80],
      ["SERVILLETAS", 1, 110],
    ],
  );
});

test("lecturas imperfectas: centavos sin punto y cantidad que no se leyó", () => {
  assert.equal(findTotal(scan("Tienda\nTOTAL A PAGAR          1,708 23").rows).total, 1708.23);
  const { rows } = scan(INVOICE.replace("lb     3 ", "lb       "));
  const [line] = parseInvoiceLines(rows);
  assert.deepEqual([line.name, line.quantity, line.unitCost, line.sure], ["Harina de trigo 25 lb", 3, 1200, false]);
});

test("NCF con la letra O en lugar del cero", () => {
  assert.equal(findInvoiceNumber(scan("NCF: BO1OOOO4521").rows), "B0100004521");
});

test("sin la palabra total, avisa que tomó el monto más alto", () => {
  const { rows } = scan(`Estacion Shell\nGasolina premium\n1,500.00\nEfectivo 2,000.00\nCambio 500.00`);
  assert.deepEqual(findTotal(rows), { total: 1500, sure: false });
});

test("fechas: día/mes, sin futuro ni vencimiento", () => {
  assert.equal(findDate(scan("Valido hasta 31/12/2025\n03/04/26").rows, "2026-12-30"), "2026-04-03");
  assert.equal(findDate(scan("Fecha 31/02/2026").rows, "2026-12-30"), null);
  assert.equal(findDate(scan("Fecha 05/06/2031").rows, "2026-12-30"), null);
});

test("menú con categorías, puntos y tamaños", () => {
  const { rows } = scan(`^NUESTRO MENU 2026\nEMPANADAS\nEmpanada de pollo ........ RD$ 75\nEmpanada de queso ........ RD$ 70.00\ncon queso criollo derretido\nBEBIDAS\nRefresco 20 oz        50\nAgua                  25\nTel. 809-813-2962`);
  assert.deepEqual(parseMenu(rows, ["Bebidas"]), [
    { name: "Empanada de pollo", price: 75, category: "Empanadas" },
    { name: "Empanada de queso", price: 70, category: "Empanadas" },
    { name: "Refresco 20 oz", price: 50, category: "Bebidas" },
    { name: "Agua", price: 25, category: "Bebidas" },
  ]);
});

test("menú de dos columnas: cada producto con la categoría de su lado", () => {
  const { rows } = scan(`PIZZAS                             POSTRES\nPizza queso          450           Flan              120\nPizza jamon          500           Bizcocho          150`);
  assert.deepEqual(
    parseMenu(rows).map((i) => [i.name, i.price, i.category]),
    [
      ["Pizza queso", 450, "Pizzas"],
      ["Flan", 120, "Postres"],
      ["Pizza jamon", 500, "Pizzas"],
      ["Bizcocho", 150, "Postres"],
    ],
  );
});

test("menú con el precio debajo del nombre", () => {
  const { rows } = scan(`Yaroa grande\nRD$ 350\nYaroa pequeña\nRD$ 250`);
  assert.deepEqual(parseMenu(rows).map((i) => [i.name, i.price]), [["Yaroa grande", 350], ["Yaroa pequeña", 250]]);
});

test("relaciona con insumos y categorías; ante la duda, ninguno", () => {
  const names = ["Harina", "Harina de maíz", "Queso cheddar", "Queso crema"];
  assert.equal(matchName("HARINA BLANQUITA 25 LB", names), "Harina");
  assert.equal(matchName("Harina de Maiz PAN", names), "Harina de maíz");
  assert.equal(matchName("Queso", names), null);
  assert.equal(matchName("Fundas", names), null);
  const cats = ["Insumos", "Electricidad", "Empaques", "Otros"];
  assert.equal(guessCategory(scan(TICKET).rows, cats), "Insumos");
  assert.equal(guessCategory(scan("EDESUR DOMINICANA\nTotal a pagar 3,200.00").rows, cats), "Electricidad");
  assert.equal(guessCategory(scan("Ferreteria Pepe\nTornillos 200.00").rows, cats), null);
});

test("una respuesta vacía no rompe nada", () => {
  assert.deepEqual(buildRows([]).rows, []);
  assert.deepEqual(buildRows([{}]).rows, []);
  assert.deepEqual(parseMenu([]), []);
  assert.deepEqual(parseInvoiceLines([]), []);
});
