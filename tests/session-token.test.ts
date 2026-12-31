import assert from "node:assert/strict";
import { test } from "node:test";
import { sessionSecret, signSession, verifySession } from "../src/lib/session-token.ts";

process.env.SESSION_SECRET = "secreto-de-prueba-1234567890-1234567890";

test("la sesión lleva la versión y se rechaza si se altera o vence", async () => {
  const now = Date.parse("2026-12-26T12:00:00Z");
  const token = await signSession({ uid: "u", bid: "b", role: "OWNER", sv: 3 }, 60, now);
  assert.equal((await verifySession(token, now))?.sv, 3);
  assert.equal(await verifySession(token, now + 61_000), null);
  const [header, , signature] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ uid: "u", bid: "otro", role: "OWNER", sv: 3, exp: 9e9 })).toString("base64url");
  assert.equal(await verifySession(`${header}.${forged}.${signature}`, now), null);
});

test("una cookie de antes, sin versión, vale como versión 0", async () => {
  const now = Date.parse("2026-12-26T12:00:00Z");
  const token = await signSession({ uid: "u", bid: "b", role: "CASHIER" } as Parameters<typeof signSession>[0], 60, now);
  assert.equal((await verifySession(token, now))?.sv, 0);
});

test("sin secreto, o con uno de menos de 32 caracteres, no se firma nada", async () => {
  const good = process.env.SESSION_SECRET;
  try {
    for (const bad of [undefined, "", "x".repeat(31), " ".repeat(40)]) {
      if (bad === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = bad;
      assert.throws(sessionSecret, /SESSION_SECRET/);
      await assert.rejects(signSession({ uid: "u", bid: "b", role: "OWNER", sv: 0 }, 60), /SESSION_SECRET/);
    }
  } finally {
    process.env.SESSION_SECRET = good;
  }
});
