import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { tokenKeyId, verifyGoogleIdToken, type GoogleKey } from "../src/lib/google-id-token.ts";

const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
const keys: GoogleKey[] = [{ ...(pair.publicKey.export({ format: "jwk" }) as GoogleKey), kid: "k1" }];
const now = Date.parse("2026-12-26T12:00:00Z");
const expected = { clientId: "ordina.apps.googleusercontent.com", nonce: "n-1", now };
const good = {
  iss: "https://accounts.google.com",
  aud: expected.clientId,
  exp: now / 1000 + 3600,
  nonce: "n-1",
  sub: "1234567890",
  email: "Ana@Gmail.com",
  email_verified: true,
  name: "Ana",
};

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
function sign(claims: object, header: object = { alg: "RS256", kid: "k1" }, key = pair.privateKey): string {
  const body = `${b64(header)}.${b64(claims)}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(key).toString("base64url")}`;
}

test("id_token correcto", () => {
  assert.deepEqual(verifyGoogleIdToken(sign(good), keys, expected), { sub: "1234567890", email: "ana@gmail.com", name: "Ana", authoritative: true });
  assert.equal(tokenKeyId(sign(good)), "k1");
});

test("Google solo responde por Gmail y Workspace", () => {
  const email = "ana@colmado.do";
  assert.equal(verifyGoogleIdToken(sign({ ...good, email }), keys, expected).authoritative, false);
  assert.equal(verifyGoogleIdToken(sign({ ...good, email, hd: "colmado.do" }), keys, expected).authoritative, true);
  assert.equal(verifyGoogleIdToken(sign({ ...good, email: "ana@gmail.com.malo.do" }), keys, expected).authoritative, false);
});

test("id_token rechazado", () => {
  const bad: [string, string][] = [
    ["firmado por otro", sign(good, undefined, other.privateKey)],
    ["llave desconocida", sign(good, { alg: "RS256", kid: "k2" })],
    ["sin firma", `${b64({ alg: "none", kid: "k1" })}.${b64(good)}.`],
    ["HS256", sign(good, { alg: "HS256", kid: "k1" })],
    ["datos cambiados", ((t) => `${t[0]}.${b64({ ...good, sub: "9" })}.${t[2]}`)(sign(good).split("."))],
    ["otro emisor", sign({ ...good, iss: "https://malo.com" })],
    ["otra aplicación", sign({ ...good, aud: "otra" })],
    ["otra aplicación (azp)", sign({ ...good, azp: "otra" })],
    ["vencido", sign({ ...good, exp: now / 1000 - 61 })],
    ["otro nonce", sign({ ...good, nonce: "n-2" })],
    ["sin nonce", sign({ ...good, nonce: undefined })],
    ["correo sin comprobar", sign({ ...good, email_verified: false })],
    ["sin correo", sign({ ...good, email: undefined })],
    ["sin sub", sign({ ...good, sub: undefined })],
  ];
  for (const [name, token] of bad) assert.throws(() => verifyGoogleIdToken(token, keys, expected), Error, name);
});
