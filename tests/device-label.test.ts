import { test } from "node:test";
import assert from "node:assert/strict";
import { deviceLabel } from "../src/lib/device-label.ts";
import { signSession, verifySession } from "../src/lib/session-token.ts";

test("deviceLabel nombra navegador y sistema solo con palabras fijas", () => {
  assert.equal(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"), "Chrome en Windows");
  assert.equal(deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0"), "Edge en Windows");
  assert.equal(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"), "Safari en iPhone");
  assert.equal(deviceLabel("Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36"), "Chrome en Android");
  assert.equal(deviceLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7; rv:132.0) Gecko/20100101 Firefox/132.0"), "Firefox en Mac");
  assert.equal(deviceLabel(null), "Dispositivo desconocido");
  assert.equal(deviceLabel('<script>alert(1)</script> Chrome/1 Windows'), "Chrome en Windows");
});

test("la sesión lleva el dispositivo, y las de antes (sin él) siguen leyéndose", async () => {
  process.env.SESSION_SECRET = "x".repeat(40);
  const now = Date.now();
  const token = await signSession({ uid: "u", bid: "b", role: "OWNER", sv: 1, did: "d-1" }, 60, now);
  assert.equal((await verifySession(token, now))?.did, "d-1");
  const old = await signSession({ uid: "u", bid: "b", role: "OWNER", sv: 1 }, 60, now);
  assert.equal((await verifySession(old, now))?.did, undefined);
  assert.equal(await verifySession(await signSession({ uid: "u", bid: "b", role: "OWNER", sv: 1, did: "x".repeat(60) }, 60, now), now), null);
});
