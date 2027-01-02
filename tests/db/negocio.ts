import { createAccount, sessionFor } from "@/lib/accounts";
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth";
import { getDb, withTransaction } from "@/lib/db";

type Handler = (request: Request, ctx: { params: Promise<never> }) => Promise<Response>;
export type Answer = { status: number; body: any };

/** Una persona con sesión: llama a las rutas de la app con su cookie firmada, como lo haría el navegador. */
async function login(userId: string) {
  const { businessId, role, sessionVersion } = await sessionFor(userId);
  const deviceId = crypto.randomUUID();
  await (await getDb()).query(`INSERT INTO auth_devices (id, user_id, secret_hash, label) VALUES (?, ?, 'pruebas', 'Pruebas')`, [deviceId, userId]);
  const token = await createSessionToken(userId, businessId, role, sessionVersion, deviceId);
  return async (method: "GET" | "POST", handler: unknown, { body, id, query = "" }: { body?: unknown; id?: string; query?: string } = {}): Promise<Answer> => {
    const request = new Request(`http://localhost/api${query}`, {
      method,
      headers: { cookie: `${SESSION_COOKIE}=${token}`, "content-type": "application/json" },
      body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
    });
    const response = await (handler as Handler)(request, { params: Promise.resolve({ id } as never) });
    return { status: response.status, body: await response.json() };
  };
}

/** Negocio nuevo con su dueño y un cajero. */
export async function newBusiness() {
  const email = () => `${crypto.randomUUID()}@pruebas.test`;
  const ownerId = await withTransaction((conn) =>
    createAccount(conn, { fullName: "Ana Paz", businessName: "Negocio de prueba", email: email(), currencySymbol: "RD$", passwordHash: null }),
  );
  const db = await getDb();
  const { businessId } = await sessionFor(ownerId);
  const cashierId = crypto.randomUUID();
  await db.query(`INSERT INTO users (id, full_name, email, password_hash, email_verified_at) VALUES (?, 'Luis Cajero', ?, 'sin-contraseña', UTC_TIMESTAMP())`, [cashierId, email()]);
  await db.query(`INSERT INTO business_members (id, business_id, user_id, role) VALUES (?, ?, ?, 'CASHIER')`, [crypto.randomUUID(), businessId, cashierId]);
  return { businessId, owner: await login(ownerId), cashier: await login(cashierId) };
}
