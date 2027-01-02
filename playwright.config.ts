import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";
import { testDatabaseUrl } from "./tests/db/base.mts";

const PORT = 3100;
// Las sesiones de Claude en la nube ya traen un Chromium aquí; en los demás equipos se usa el de Playwright.
const CLOUD_CHROMIUM = "/opt/pw-browsers/chromium";

/**
 * Pruebas de pantalla (tests/pantallas) en teléfono y computadora. Abren Ordina en modo desarrollo con su propia base de
 * pruebas: en producción haría falta Turnstile para entrar.
 */
export default defineConfig({
  testDir: "./tests/pantallas",
  globalSetup: "./tests/pantallas/preparar.ts",
  forbidOnly: !!process.env.CI,
  // Un solo servidor de desarrollo compila las pantallas a medida que se abren.
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${PORT}`, locale: "es-DO", timezoneId: "America/Santo_Domingo", screenshot: "only-on-failure", launchOptions: existsSync(CLOUD_CHROMIUM) ? { executablePath: CLOUD_CHROMIUM } : {} },
  projects: [
    { name: "telefono", use: { viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true } },
    { name: "computadora", use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    timeout: 120_000,
    env: {
      DATABASE_URL: testDatabaseUrl("ordina_pantallas_pruebas"),
      SESSION_SECRET: "secreto-solo-para-pruebas-0123456789",
      ORDINA_LOGIN_CODE: "off",
      // Vacías a propósito: ganan a las de .env.local, para no mandar correos ni usar servicios reales.
      RESEND_API_KEY: "",
      TURNSTILE_SITE_KEY: "",
      TURNSTILE_SECRET_KEY: "",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_VISION_CREDENTIALS: "",
      PUBLIC_APP_URL: "",
    },
  },
});
