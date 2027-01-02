import { beforeEach, expect, test, vi } from "vitest";

// after() de Next solo existe dentro de una solicitud real; aquí lo que va después de responder no se ejecuta.
vi.mock("next/server", () => ({ after: () => {} }));

import { POST as createExpense } from "@/app/api/expenses/route";
import { GET as listSales, POST as createSale } from "@/app/api/sales/route";
import { POST as voidSale } from "@/app/api/sales/[id]/void/route";
import { POST as closeShift } from "@/app/api/shifts/[id]/close/route";
import { POST as openShift } from "@/app/api/shifts/route";
import { getDb } from "@/lib/db";
import { newBusiness } from "./negocio";

let shop: Awaited<ReturnType<typeof newBusiness>>;
beforeEach(async () => {
  shop = await newBusiness();
});

const sale = (cents: number, quantity = 1) => ({
  channel: "counter",
  customer_name: "Cliente",
  payment_method: "cash",
  items: [{ catalog_item_id: null, item_name: "Servicio", unit_price_cents: cents, quantity }],
});

async function open(cents = 0): Promise<string> {
  const res = await shop.owner("POST", openShift, { body: { opened_by: "Ana Paz", opening_cash_cents: cents } });
  expect(res.status).toBe(201);
  return res.body.shift.id;
}

async function expense(cents: number): Promise<void> {
  const [[category]] = (await (await getDb()).query(`SELECT id FROM expense_categories WHERE business_id = ? LIMIT 1`, [shop.businessId])) as unknown as [[{ id: string }]];
  const body = { description: "Gasolina", category: category.id, payment_source: "cash_drawer", amount_cents: cents };
  expect((await shop.owner("POST", createExpense, { body })).status).toBe(201);
}

test("sin turno abierto no se vende", async () => {
  expect((await shop.cashier("POST", createSale, { body: sale(10_000) })).status).toBe(409);
});

test("un negocio no abre dos turnos a la vez, ni con dos solicitudes juntas", async () => {
  const body = { opened_by: "Ana Paz", opening_cash_cents: 0 };
  const both = await Promise.all([shop.owner("POST", openShift, { body }), shop.cashier("POST", openShift, { body })]);
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
});

test("el cierre recalcula el cuadre en el servidor", async () => {
  const id = await open(100_000);
  await shop.cashier("POST", createSale, { body: sale(25_000, 2) });
  await expense(20_000);
  const { status, body } = await shop.owner("POST", closeShift, { id, body: { closed_by: "Ana Paz", counted_cash_cents: 129_000, expected_cash_cents: 1 } });
  expect(status).toBe(200);
  expect(body.closing).toMatchObject({ sales_cash_cents: 50_000, expenses_cash_cents: 20_000, expected_cash_cents: 130_000, difference_cents: -1_000 });
});

// Importa para el turno automático: «contado = esperado» no sirve cuando los gastos en efectivo pasan de las ventas.
test("con más gastos que efectivo, el esperado es negativo y solo se cierra contando cero o más", async () => {
  const id = await open();
  await expense(50_000);
  expect((await shop.owner("POST", closeShift, { id, body: { closed_by: "Ana Paz", counted_cash_cents: -50_000 } })).status).toBe(400);
  const { status, body } = await shop.owner("POST", closeShift, { id, body: { closed_by: "Ana Paz", counted_cash_cents: 0 } });
  expect(status).toBe(200);
  expect(body.closing).toMatchObject({ expected_cash_cents: -50_000, counted_cash_cents: 0, difference_cents: 50_000 });
});

test("el cajero no anula; el dueño sí, mientras el turno siga abierto", async () => {
  const shift = await open();
  const first = (await shop.cashier("POST", createSale, { body: sale(10_000) })).body.id;
  const second = (await shop.cashier("POST", createSale, { body: sale(10_000) })).body.id;
  const reason = { void_reason: "Error de cobro" };
  expect((await shop.cashier("POST", voidSale, { id: first, body: reason })).status).toBe(403);
  expect((await shop.owner("POST", voidSale, { id: first, body: reason })).status).toBe(200);
  await shop.owner("POST", closeShift, { id: shift, body: { closed_by: "Ana Paz", counted_cash_cents: 10_000 } });
  expect((await shop.owner("POST", voidSale, { id: second, body: reason })).status).toBe(409);
});

test("un negocio no ve ni anula las ventas de otro", async () => {
  const shift = await open();
  const id = (await shop.owner("POST", createSale, { body: sale(10_000) })).body.id;
  const other = await newBusiness();
  expect((await other.owner("GET", listSales, { query: `?shift_id=${shift}` })).body.sales).toEqual([]);
  expect((await other.owner("POST", voidSale, { id, body: { void_reason: "Ajena" } })).status).toBe(404);
  expect((await shop.owner("GET", listSales, { query: `?shift_id=${shift}` })).body.sales).toHaveLength(1);
});
