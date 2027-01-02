import { execFileSync } from "node:child_process";
import { request } from "@playwright/test";
import mysql from "mysql2/promise";
import { resetDatabase, testDatabaseUrl } from "../db/base.mts";
import { EMAIL, PASSWORD, SESSION_FILE } from "./sesion";

const DATABASE = "ordina_pantallas_pruebas";
const URL = "http://localhost:3100";

/** Base vacía, un negocio con su dueño y turno abierto, y la sesión guardada para todas las pruebas. */
export default async function prepare(): Promise<void> {
  await resetDatabase(DATABASE);
  const api = await request.newContext({ baseURL: URL });
  const credentials = { data: { email: EMAIL, password: PASSWORD } };
  // La primera solicitud que usa la base crea las tablas. Todavía no hay cuenta: tiene que responder 401.
  const first = await api.post("/api/auth/login", credentials);
  if (first.status() !== 401) throw new Error(`Ordina no preparó la base de pruebas (${first.status()}): ${await first.text()}`);

  const hash = execFileSync("node", ["scripts/hash-password.mjs", PASSWORD], { encoding: "utf8" }).trim();
  const db = await mysql.createConnection({ uri: testDatabaseUrl(DATABASE) });
  await db.query(`INSERT INTO users (id, full_name, email, password_hash, email_verified_at) VALUES ('u1', 'Ana Paz', ?, ?, UTC_TIMESTAMP())`, [EMAIL, hash]);
  await db.query(`INSERT INTO businesses (id, owner_user_id, name, slug, currency_symbol) VALUES ('b1', 'u1', 'Negocio de prueba', 'prueba', 'RD$')`);
  await db.query(`INSERT INTO business_members (id, business_id, user_id, role) VALUES ('m1', 'b1', 'u1', 'OWNER')`);
  await db.end();

  const login = await api.post("/api/auth/login", credentials);
  if (!login.ok()) throw new Error(`No se pudo entrar: ${await login.text()}`);
  const shift = await api.post("/api/shifts", { data: { opened_by: "Ana Paz", opening_cash_cents: 100_000 } });
  if (!shift.ok()) throw new Error(`No se pudo abrir el turno: ${await shift.text()}`);
  await api.storageState({ path: SESSION_FILE });
  await api.dispose();
}
