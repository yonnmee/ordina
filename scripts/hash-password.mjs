// Genera el hash scrypt de una contraseña, en el mismo formato que usa la app (src/lib/password.ts).
// Uso:  node scripts/hash-password.mjs "mi-contraseña"
// Pega el resultado en users.password_hash (por ejemplo, en db/seeds/demo_sandra_empanadas.sql).
import { randomBytes, scryptSync } from "node:crypto";

const password = process.argv[2];
if (!password || password.length < 8) {
  console.error('Uso: node scripts/hash-password.mjs "contraseña de al menos 8 caracteres"');
  process.exit(1);
}

const N = 16384;
const r = 8;
const p = 1;
const salt = randomBytes(16);
const key = scryptSync(password.normalize("NFKC"), salt, 64, { N, r, p, maxmem: 64 * 1024 * 1024 });
console.log(`scrypt$${N}$${r}$${p}$${salt.toString("base64")}$${key.toString("base64")}`);
