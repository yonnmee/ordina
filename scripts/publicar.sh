#!/bin/bash
# Publica en el servidor de Azure lo último de main. Se corre como root, desde el portal de Azure:
# máquina virtual → Operaciones → Ejecutar comando → RunShellScript (ver README → "Publicar en el servidor").
# Al final muestra la demora con la base y el tamaño de la máquina. No muestra contraseñas.
set -o pipefail
APP=${APP:-/var/www/ordina}
LOG=$(mktemp -d)
fail() { echo "NO SE PUBLICÓ: $1"; exit 1; }
[ "$(id -u)" = 0 ] || fail "corre este script como root (sudo)."
cd "$APP" || fail "no existe $APP."

# El proceso de pm2 que tiene a "ordina": dice con qué usuario y con qué Node corre la app.
PM2_USER=
for pid in $(pgrep -f 'PM2 v.*God Daemon'); do
  user=$(stat -c %U "/proc/$pid")
  bin=$(dirname "$(readlink "/proc/$pid/exe")")
  if (cd / && sudo -H -u "$user" env PATH="$bin:/usr/local/bin:/usr/bin:/bin" pm2 describe ordina) >/dev/null 2>&1; then
    PM2_USER=$user
    export PATH="$bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
    break
  fi
done
[ -n "$PM2_USER" ] || fail "no encontré \"ordina\" en pm2."

# Sin un SESSION_SECRET de 32 caracteres la app no arranca: se revisa antes de tocar la versión que está funcionando.
# Mismo orden que Next: primero el entorno del proceso y después los archivos. Solo se mira el largo.
APP_PID=$(cd / && sudo -H -u "$PM2_USER" env PATH="$PATH" pm2 pid ordina 2>/dev/null | tail -n 1)
SECRET_LENGTH=$(node -e '
const fs = require("fs"), { parseEnv } = require("util");
const read = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
const env = {};
for (const f of [".env", ".env.production", ".env.local", ".env.production.local"]) Object.assign(env, parseEnv(read(f)));
if (+process.argv[1] > 0) for (const l of read(`/proc/${process.argv[1]}/environ`).split("\0")) {
  const i = l.indexOf("="); if (i > 0) env[l.slice(0, i)] = l.slice(i + 1);
}
console.log((env.SESSION_SECRET ?? env.ADMIN_SESSION_SECRET ?? "").trim().length);' "$APP_PID")
[ "${SECRET_LENGTH:-0}" -ge 32 ] || fail "SESSION_SECRET tiene ${SECRET_LENGTH:-0} caracteres y necesita 32 o más. Cámbialo en $APP/.env.local (openssl rand -hex 32). Todos tendrán que volver a entrar."

# Git rechaza la carpeta si la usa alguien que no es su dueño ("dubious ownership"): cada paso corre como el dueño.
OWNER=$(stat -c %U .)
[ "$OWNER" != UNKNOWN ] || fail "el dueño de $APP no es un usuario de esta máquina."
as() { local who=$1; shift; sudo -H -u "$who" env PATH="$PATH" GIT_TERMINAL_PROMPT=0 "$@"; }
# Si Node está instalado en la carpeta privada de otro usuario, el dueño no lo puede usar: entonces instala root.
BUILDER=$OWNER
as "$OWNER" node -v >/dev/null 2>&1 || BUILDER=root

as "$OWNER" git pull --ff-only >"$LOG/git" 2>&1 || { tail -n 12 "$LOG/git"; fail "git pull falló."; }
as "$BUILDER" npm ci --include=dev >"$LOG/npm" 2>&1 || { tail -n 15 "$LOG/npm"; fail "npm ci falló."; }
as "$BUILDER" npm run build >"$LOG/build" 2>&1 || { tail -n 15 "$LOG/build"; fail "la compilación falló."; }
[ "$BUILDER" = "$OWNER" ] || chown -R --reference=. node_modules .next
as "$PM2_USER" pm2 restart ordina >"$LOG/pm2" 2>&1 || { tail -n 12 "$LOG/pm2"; fail "pm2 no pudo reiniciar."; }
echo "PUBLICADO: $(as "$OWNER" git log -1 --format='%h %s')"

node -e '
const fs = require("fs"), net = require("net");
let url = process.env.DATABASE_URL;
for (const f of [".env", ".env.production", ".env.local"]) {
  try {
    const m = fs.readFileSync(f, "utf8").match(/^DATABASE_URL=(.*)$/m);
    if (m) url = m[1].trim().replace(/^["\x27]|["\x27]$/g, "");
  } catch {}
}
let db;
try { db = new URL(url); } catch { console.log("BASE: no pude leer DATABASE_URL"); process.exit(); }
let best = Infinity, n = 0;
const ping = () => {
  const start = performance.now();
  const s = net.connect(+db.port || 3306, db.hostname, () => {
    best = Math.min(best, performance.now() - start);
    s.destroy();
    if (++n < 5) ping(); else console.log("DEMORA CON LA BASE: " + best.toFixed(1) + " ms");
  });
  s.setTimeout(10000, () => { console.log("BASE: sin respuesta"); s.destroy(); });
  s.on("error", (e) => console.log("BASE: " + e.code));
};
ping();'
curl -s -m 5 --noproxy '*' -H Metadata:true 'http://169.254.169.254/metadata/instance/compute?api-version=2021-02-01' | grep -oE '"(location|vmSize)":"[^"]*"'
echo "PROCESADORES: $(nproc)"
free -m | head -n 2
