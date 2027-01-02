import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { SESSION_FILE } from "./sesion";

const SCREENS = ["/dashboard", "/venta", "/gastos", "/pedidos", "/catalogo", "/flujo-de-caja", "/reporte", "/transacciones", "/inventario", "/impuestos", "/certificacion", "/ajustes"];

/** Fallas que ya existían al crear estas pruebas. Al arreglar una, quítala de aquí; no agregues nuevas. */
const KNOWN = [
  // Contraste de «Continuar después» en Certificación DGII (src/components/impuestos/certificacion.tsx).
  'a.mx-auto[href="/dashboard"]',
];

async function checkScreen(page: Page) {
  await page.waitForLoadState("networkidle");
  // Contra el ancho pedido y no contra clientWidth: en un teléfono la página crece junto con lo que se sale.
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect.soft(width, "la pantalla se sale de lado").toBeLessThanOrEqual(page.viewportSize()!.width);
  const axe = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]);
  for (const selector of KNOWN) axe.exclude(selector);
  const { violations } = await axe.analyze();
  const serious = violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  expect.soft(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), "fallas de accesibilidad").toEqual([]);
}

test("la página de entrada", async ({ page }) => {
  await page.goto("/login");
  await checkScreen(page);
});

test.describe("con sesión", () => {
  test.use({ storageState: SESSION_FILE });
  for (const path of SCREENS) {
    test(path, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(path));
      await checkScreen(page);
    });
  }

  test("cobrar una venta en efectivo", async ({ page }) => {
    await page.goto("/venta");
    await page.getByRole("button", { name: "Producto libre" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nombre").fill("Servicio de prueba");
    await dialog.getByLabel("Precio").fill("150");
    await dialog.getByRole("button", { name: "Agregar al carrito" }).click();
    await page.getByPlaceholder("Nombre del cliente").fill("Cliente de prueba");
    const saved = page.waitForResponse((r) => r.url().endsWith("/api/sales") && r.request().method() === "POST");
    await page.getByRole("button", { name: /^Cobrar.*150/ }).click();
    expect((await saved).status()).toBe(201);
    await expect(page.getByRole("status").filter({ hasText: "Cobrado" })).toBeVisible();
  });
});
