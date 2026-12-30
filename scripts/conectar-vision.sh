#!/bin/bash
# Conecta Ordina con Google Cloud Vision (escanear en Gastos, Inventario y Catálogo). Se corre como root desde el
# portal de Azure: máquina virtual → Operaciones → Ejecutar comando → RunShellScript (README → "Subir documentos").
# Antes hay que dejar el archivo JSON de la cuenta de servicio en /tmp/vision.json. Primero lo prueba con Google y solo
# si funciona lo guarda en .env.local; al final borra /tmp/vision.json. No muestra la clave.
# Ordina la usa cuando se reinicia: después corre scripts/publicar.sh.
set -o pipefail
APP=${APP:-/var/www/ordina}
KEY=${KEY:-/tmp/vision.json}
trap 'rm -f "$KEY"' EXIT
fail() { echo "NO SE CONECTÓ: $1"; exit 1; }
[ "$(id -u)" = 0 ] || fail "corre este script como root (sudo)."
[ -d "$APP" ] || fail "no existe $APP."
[ -s "$KEY" ] || fail "falta $KEY con el contenido del archivo JSON de Google."
chmod 600 "$KEY"

# El mismo Node con el que corre la app (puede no estar en el PATH de root).
for pid in $(pgrep -f 'PM2 v.*God Daemon'); do PATH="$(dirname "$(readlink "/proc/$pid/exe")"):$PATH"; done
command -v node >/dev/null || fail "no encontré Node."

APP="$APP" KEY="$KEY" node <<'JS'
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const fail = (m) => { console.log("NO SE CONECTÓ: " + m); process.exit(1); };
let c;
try { c = JSON.parse(fs.readFileSync(process.env.KEY, "utf8").replace(/^\uFEFF/, "").trim()); } catch { fail("el texto pegado no es el archivo JSON completo. Cópialo entero, desde { hasta }."); }
if (c.type !== "service_account" || !c.client_email || !c.private_key) fail("ese archivo no es la clave de una cuenta de servicio.");
(async () => {
  const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const now = Math.floor(Date.now() / 1000), aud = "https://oauth2.googleapis.com/token";
  const unsigned = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({ iss: c.client_email, scope: "https://www.googleapis.com/auth/cloud-vision", aud, iat: now, exp: now + 3600 });
  let sign;
  try { sign = crypto.createSign("RSA-SHA256").update(unsigned).sign(c.private_key, "base64url"); } catch { fail("la clave llegó cortada. Copia el archivo entero otra vez."); }
  const t = await fetch(aud, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: unsigned + "." + sign }) });
  const token = await t.json().catch(() => ({}));
  if (!token.access_token) fail("Google no aceptó la clave (" + (token.error_description || token.error || t.status) + ").");
  // Prueba con un punto blanco: comprueba permiso, API activa y facturación.
  const content = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==";
  const v = await fetch("https://vision.googleapis.com/v1/images:annotate", {
    method: "POST",
    headers: { authorization: "Bearer " + token.access_token, "content-type": "application/json" },
    body: JSON.stringify({ requests: [{ image: { content }, features: [{ type: "DOCUMENT_TEXT_DETECTION" }] }] }),
  });
  if (!v.ok) {
    const e = (await v.json().catch(() => ({}))).error || {};
    const m = e.message || "HTTP " + v.status;
    if (/billing/i.test(m)) fail("falta activar la facturación en el proyecto de Google Cloud.");
    if (/has not been used|disabled/i.test(m)) fail("falta activar Cloud Vision API en el proyecto. Si acabas de activarla, espera unos minutos.");
    fail("Google respondió: " + m);
  }
  const file = path.join(process.env.APP, ".env.local");
  const isNew = !fs.existsSync(file);
  const old = isNew ? "" : fs.readFileSync(file, "utf8");
  const line = "GOOGLE_VISION_CREDENTIALS=" + Buffer.from(JSON.stringify({ client_email: c.client_email, private_key: c.private_key })).toString("base64");
  const kept = old.split("\n").filter((l) => !/^\s*GOOGLE_VISION_CREDENTIALS\s*=/.test(l)).join("\n").replace(/\n*$/, "");
  // Se escribe sobre el mismo archivo: conserva su dueño y sus permisos.
  fs.writeFileSync(file, (kept ? kept + "\n" : "") + line + "\n", { mode: 0o600 });
  if (isNew) { const s = fs.statSync(process.env.APP); fs.chownSync(file, s.uid, s.gid); }
  console.log("CONECTADO CON GOOGLE VISION");
})().catch((e) => fail("no hubo respuesta de Google (" + (e.cause?.code || e.message) + ")."));
JS
