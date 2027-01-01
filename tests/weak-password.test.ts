import { test } from "node:test";
import assert from "node:assert/strict";
import { COMMON_PASSWORDS } from "../src/lib/common-passwords.ts";
import { isWeakPassword } from "../src/lib/weak-password.ts";

test("rechaza las contraseñas más usadas, las secuencias y las palabras obvias con números", () => {
  assert.equal(COMMON_PASSWORDS.size, 10_000);
  for (const p of ["password", "PASSWORD1", "12345678", "87654321", "qwertyuiop", "aaaaaaaa", "abababab", "Contraseña2027", "contrasena!", "Ordina2027", "admin1234", "empanadas1", "01011990", "8098132962"]) {
    assert.equal(isWeakPassword(p), true, p);
  }
});

test("rechaza el correo, el nombre y el negocio de la persona, con o sin números", () => {
  const own = ["maria.perez88@ejemplo.com", "María Pérez", "Colmado Don José"];
  for (const p of ["mariaperez", "María2027", "perez12345", "maria.perez88", "maria.perez88@ejemplo.com", "ColmadoDonJose1", "maria.perez2027"]) {
    assert.equal(isWeakPassword(p, own), true, p);
  }
});

test("acepta contraseñas razonables, también en español y con espacios", () => {
  const own = ["maria@ejemplo.com", "María Pérez", "Colmado Don José"];
  for (const p of ["guagua lámpara tambor", "mangoLluvia47", "xK9#mQ2vLp", "mariachi-rojo-71", "José come 3 yaniqueques"]) {
    assert.equal(isWeakPassword(p, own), false, p);
  }
});
