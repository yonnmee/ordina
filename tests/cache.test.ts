import assert from "node:assert/strict";
import { test } from "node:test";
import { createCache } from "../src/lib/cache.ts";

/** fetcher manual: cada solicitud queda pendiente hasta que la prueba la resuelve. */
function setup() {
  const calls: { url: string; resolve: (v: unknown) => void; reject: (e: Error) => void }[] = [];
  let time = 1_000;
  const cache = createCache((url) => new Promise((resolve, reject) => calls.push({ url, resolve, reject })), () => time);
  return { cache, calls, wait: (ms: number) => (time += ms) };
}

test("muestra lo último mientras vuelve a leer", async () => {
  const { cache, calls } = setup();
  const first = cache.load("/a");
  calls[0].resolve(1);
  await first;
  const second = cache.load("/a");
  assert.deepEqual([cache.get("/a").data, cache.get("/a").loading], [1, true]);
  calls[1].resolve(2);
  await second;
  assert.deepEqual([cache.get("/a").data, cache.get("/a").loading], [2, false]);
});

test("dos lecturas a la vez salen como una sola solicitud", () => {
  const { cache, calls } = setup();
  cache.load("/a");
  cache.load("/a");
  assert.equal(calls.length, 1);
});

test("después de guardar no se queda con una respuesta anterior al cambio", async () => {
  const { cache, calls } = setup();
  const old = cache.load("/a");
  const fresh = cache.load("/a", { fresh: true });
  calls[1].resolve("nuevo");
  await fresh;
  calls[0].resolve("viejo");
  await old;
  assert.equal(cache.get("/a").data, "nuevo");
});

test("un cambio local descarta la lectura que venía en camino", async () => {
  const { cache, calls } = setup();
  const first = cache.load("/a");
  calls[0].resolve(1);
  await first;
  const pending = cache.load("/a");
  cache.update<number>("/a", (n) => n + 10);
  calls[1].resolve(1);
  await pending;
  assert.deepEqual([cache.get("/a").data, cache.get("/a").loading], [11, false]);
});

test("si falla, conserva lo último, avisa y vuelve a intentar", async () => {
  const { cache, calls } = setup();
  const first = cache.load("/a");
  calls[0].resolve(1);
  await first;
  const failed = cache.load("/a");
  calls[1].reject(new Error("Sin conexión"));
  await failed;
  assert.deepEqual([cache.get("/a").data, cache.get("/a").error], [1, "Sin conexión"]);
  cache.load("/a", { maxAge: 30_000 });
  assert.equal(calls.length, 3);
});

test("maxAge evita leer de nuevo algo reciente", async () => {
  const { cache, calls, wait } = setup();
  const first = cache.load("/a");
  calls[0].resolve(1);
  await first;
  wait(29_000);
  cache.load("/a", { maxAge: 30_000 });
  assert.equal(calls.length, 1);
  wait(2_000);
  cache.load("/a", { maxAge: 30_000 });
  assert.equal(calls.length, 2);
});
