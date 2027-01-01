#!/bin/bash
# Publica en el servidor de Azure UNA versión de main, indicada con su número completo (40 letras y números). Se corre
# como root desde el portal de Azure: máquina virtual → Operaciones → Ejecutar comando → RunShellScript
# (README → "Publicar en el servidor"). Root solo lo arranca: descargar, instalar, compilar y reiniciar lo hace el
# usuario de la app. Al final muestra la demora con la base y el tamaño de la máquina. No muestra contraseñas.
set -o pipefail
APP=${APP:-/var/www/ordina}
fail() { echo "NO SE PUBLICÓ: $1"; exit 1; }

# Todo va dentro de una función: si la descarga del script se corta, no corre nada a medias.
main() {
VERSION=$1
[[ "$VERSION" =~ ^[0-9a-f]{40}$ ]] || fail "indica la versión completa (40 letras y números). Está en https://github.com/yonnmee/ordina/commits/main"
[ "$(id -u)" = 0 ] || fail "corre este script como root (sudo)."
cd "$APP" || fail "no existe $APP."
LOG=$(mktemp -d)

# El usuario de la app es el dueño de la carpeta, y también el que tiene a "ordina" en pm2. Nunca root.
APP_USER=$(stat -c %U .)
[ "$APP_USER" != UNKNOWN ] || fail "el dueño de $APP no es un usuario de esta máquina."
[ "$APP_USER" != root ] || fail "$APP es de root, y Ordina no se compila como root. Pásala al usuario de la app."
PM2_PID=$(pgrep -u "$APP_USER" -f 'PM2 v.*God Daemon' | head -n 1)
[ -n "$PM2_PID" ] || fail "el usuario $APP_USER no tiene pm2 corriendo."
PATH="$(dirname "$(readlink "/proc/$PM2_PID/exe")"):/usr/local/bin:/usr/bin:/bin"
as() { sudo -H -u "$APP_USER" env PATH="$PATH" GIT_TERMINAL_PROMPT=0 "$@" </dev/null; }
as pm2 describe ordina >/dev/null 2>&1 || fail "no encontré \"ordina\" en pm2 de $APP_USER."

# Sin un SESSION_SECRET de 32 caracteres la app no arranca: se revisa antes de tocar la versión que está funcionando.
# Mismo orden que Next: primero el entorno del proceso y después los archivos. Solo se mira el largo.
APP_PID=$(as pm2 pid ordina 2>/dev/null | tail -n 1)
SECRET_LENGTH=$(as node -e '
const fs = require("fs"), { parseEnv } = require("util");
const read = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
const env = {};
for (const f of [".env", ".env.production", ".env.local", ".env.production.local"]) Object.assign(env, parseEnv(read(f)));
if (+process.argv[1] > 0) for (const l of read(`/proc/${process.argv[1]}/environ`).split("\0")) {
  const i = l.indexOf("="); if (i > 0) env[l.slice(0, i)] = l.slice(i + 1);
}
console.log((env.SESSION_SECRET ?? env.ADMIN_SESSION_SECRET ?? "").trim().length);' "$APP_PID")
[ "${SECRET_LENGTH:-0}" -ge 32 ] || fail "SESSION_SECRET tiene ${SECRET_LENGTH:-0} caracteres y necesita 32 o más. Cámbialo en $APP/.env.local (openssl rand -hex 32). Todos tendrán que volver a entrar."

as git fetch --quiet origin main >"$LOG/git" 2>&1 || { tail -n 12 "$LOG/git"; fail "no se pudo leer GitHub."; }
as git merge-base --is-ancestor "$VERSION" FETCH_HEAD 2>/dev/null || fail "la versión $VERSION no está en main."
as git merge --ff-only "$VERSION" >"$LOG/git" 2>&1 || { tail -n 12 "$LOG/git"; fail "git no pudo pasar a esa versión."; }
[ "$(as git rev-parse HEAD)" = "$VERSION" ] || fail "el servidor ya tiene una versión más nueva que la indicada."
# --ignore-scripts: ningún paquete puede correr código propio al instalarse (hoy ninguno lo necesita).
as npm ci --include=dev --ignore-scripts >"$LOG/npm" 2>&1 || { tail -n 15 "$LOG/npm"; fail "npm ci falló."; }
as npm run build >"$LOG/build" 2>&1 || { tail -n 15 "$LOG/build"; fail "la compilación falló."; }
as pm2 restart ordina >"$LOG/pm2" 2>&1 || { tail -n 12 "$LOG/pm2"; fail "pm2 no pudo reiniciar."; }
echo "PUBLICADO: $(as git log -1 --format='%h %s')"

as node -e '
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
rm -rf "$LOG"
}
main "$@"
