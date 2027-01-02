import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { testDatabaseUrl } from "./tests/db/base.mts";

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** Pruebas contra una base MySQL real (tests/db). Las de cálculos, sin base, siguen en tests/*.test.ts con `npm test`. */
export default defineConfig({
  resolve: { alias: { "@": path("./src"), "server-only": path("./tests/db/server-only.ts") } },
  test: {
    include: ["tests/db/**/*.test.ts"],
    globalSetup: "./tests/db/preparar.ts",
    // Todos los archivos comparten la base: van uno detrás de otro, y cada prueba crea su propio negocio.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    env: {
      DATABASE_URL: testDatabaseUrl("ordina_pruebas"),
      SESSION_SECRET: "secreto-solo-para-pruebas-0123456789",
      // Vacías: ninguna prueba manda correos.
      RESEND_API_KEY: "",
      AUTH_FROM_EMAIL: "",
      ALERT_FROM_EMAIL: "",
    },
  },
});
