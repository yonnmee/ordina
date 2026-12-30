import assert from "node:assert/strict";
import { test } from "node:test";
import { DGII_STEPS } from "../src/lib/dgii-steps.ts";
import { dgiiProgress, MANUAL_STEP_KEYS, manualStepError, stepKey, stepValue } from "../src/lib/fiscal/onboarding.ts";

const base = { available: true, saved: new Map<string, string | null>(), certificate: false, sequences: false };
const doneSteps = (p: ReturnType<typeof dgiiProgress>) => DGII_STEPS.filter((s) => p.done[s]);

test("sin nada hecho: 0 de 8, con los ocho pasos en la respuesta", () => {
  const p = dgiiProgress(base);
  assert.deepEqual([p.available, p.completed, p.total], [true, 0, 8]);
  assert.deepEqual(Object.keys(p.done), [...DGII_STEPS]);
  assert.deepEqual(doneSteps(p), []);
});

test("los pasos manuales salen de lo guardado; desmarcado o vacío no cuenta", () => {
  const saved = new Map([[stepKey("solicitud"), stepValue(true)], [stepKey("pruebas"), stepValue(false)], [stepKey("declaracion"), null]]);
  const p = dgiiProgress({ ...base, saved });
  assert.deepEqual(doneSteps(p), ["solicitud"]);
  assert.equal(p.completed, 1);
});

test("certificado y secuencias dependen de los datos, nunca de lo guardado", () => {
  const saved = new Map([[stepKey("certificado"), "1"], [stepKey("secuencias"), "1"]]);
  assert.equal(dgiiProgress({ ...base, saved }).completed, 0);
  assert.deepEqual(doneSteps(dgiiProgress({ ...base, certificate: true })), ["certificado"]);
  assert.deepEqual(doneSteps(dgiiProgress({ ...base, sequences: true })), ["secuencias"]);
});

test("todo hecho: 8 de 8; sin tablas fiscales, todo en false", () => {
  const all = { available: true, saved: new Map(MANUAL_STEP_KEYS.map((k) => [k, "1"])), certificate: true, sequences: true };
  assert.equal(dgiiProgress(all).completed, 8);
  const off = dgiiProgress({ ...all, available: false });
  assert.deepEqual([off.available, off.completed, off.total, doneSteps(off).length], [false, 0, 8, 0]);
});

test("cada paso manual tiene su clave y los automáticos no se marcan a mano", () => {
  assert.equal(new Set(MANUAL_STEP_KEYS).size, 6);
  // setting_key es VARCHAR(60).
  assert.ok(MANUAL_STEP_KEYS.every((k) => k.length <= 60));
  assert.equal(manualStepError("solicitud"), null);
  assert.match(manualStepError("certificado")!, /Ordina marca/);
  assert.match(manualStepError("secuencias")!, /Ordina marca/);
  for (const bad of ["otro", "", null, undefined, 3, ["solicitud"], "toString"]) assert.equal(manualStepError(bad), "Ese paso no existe.");
});
