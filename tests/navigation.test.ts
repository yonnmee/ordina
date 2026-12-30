import assert from "node:assert/strict";
import { test } from "node:test";
import { isGroup, MAIN, OPERATIONS, SCREENS, searchFunctions, visibleEntries, type NavEntry } from "../src/lib/navigation.ts";

const labels = (entries: NavEntry[]) => entries.map((e) => e.label);

test("el menú sale en el orden pedido", () => {
  assert.deepEqual(labels(MAIN), ["Inicio", "Gastos", "Pedidos", "Catálogo", "Flujo de caja", "Reportes"]);
  assert.deepEqual(labels(OPERATIONS), ["Inventario", "Impuestos", "Mi negocio", "Ajustes"]);
  assert.deepEqual([...MAIN, ...OPERATIONS].filter(isGroup).map((g) => g.id), ["negocio"]);
});

test("el cajero no ve lo del dueño ni en el menú ni en el buscador", () => {
  assert.deepEqual(labels(visibleEntries(OPERATIONS, false)), ["Inventario", "Ajustes"]);
  assert.ok(searchFunctions("", false).every((r) => !r.manager));
  assert.deepEqual(searchFunctions("607", false), []);
});

test("lo que quedó dentro de otra pantalla se sigue encontrando y marca su opción", () => {
  assert.equal(searchFunctions("transacciones", false)[0].href, "/transacciones");
  assert.equal(searchFunctions("comprobantes", true)[0].group, "Impuestos");
  const marks = (href: string) => SCREENS.find((s) => s.href === href)?.id;
  assert.equal(marks("/transacciones"), "reportes");
  assert.equal(marks("/impuestos#compras"), "impuestos");
  assert.equal(marks("/impuestos#configuracion"), "fiscal");
});
