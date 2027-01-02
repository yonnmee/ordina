# Ordina

Plataforma SaaS **multi-negocio** para registrar ventas, gastos, turnos, pedidos, inventario y el cierre diario.
Cada negocio se registra en `/register` y solo ve sus propios datos. Sandra Empanadas es un negocio más
(`db/seeds/demo_sandra_empanadas.sql`), sin nada fijo en el código.
Next.js (App Router) + TypeScript + Tailwind CSS v4 + MySQL 8 / TiDB (`mysql2/promise`).

## Estructura

```
db/
  schema.sql                       Esquema limpio multi-negocio (base nueva)
  migrations/009_multitenant.sql   Paso de una base de un solo negocio a multi-negocio
  migrations/010_cliente_ventas.sql  Nombre del cliente en las ventas (obligatorio en Mostrador)
  migrations/012_facturacion_fiscal.sql  Tablas fiscales: NCF, e-CF, compras y reportes (también se aplica al arrancar)
  migrations/014_codigos_correo.sql  Códigos por correo, correo confirmado y versión de sesión (también se aplica al arrancar)
  migrations/015_google.sql        Cuenta de Google conectada a cada usuario (también se aplica al arrancar)
  migrations/016_abonos.sql        Abonos de pedidos como dinero recibido (también se aplica al arrancar)
  migrations/017_recetas_costos.sql  Receta y costo de cada producto (también se aplica al arrancar)
  seeds/demo_sandra_empanadas.sql  Sandra como primer usuario/negocio, con su catálogo
scripts/hash-password.mjs          Hash scrypt para el seed
src/
  proxy.ts                         Protege páginas y /api/* (cookie firmada)
  lib/session-token.ts · password.ts · auth.ts   Sesión (JWT HS256) y requireBusinessSession(request)
  lib/email-codes.ts · auth-emails.ts · email.ts   Códigos de 6 dígitos y correos con Resend
  lib/google.ts · google-id-token.ts   "Continuar con Google" (OpenID Connect en el servidor)
  lib/turnstile.ts                 Verificación de Cloudflare Turnstile en el servidor
  lib/business.ts · integrations.ts · settings.ts   Negocio, llaves de pedidos web y ajustes por negocio
  lib/schema.ts                    Crea y migra tablas al arrancar (idempotente)
  lib/{catalog,sales,orders,queries,...}.ts   Consultas: todas reciben businessId
  lib/costs.ts · recipes.ts        Costo de los productos, descuento de insumos al vender y ganancia
  lib/dgii.ts                      Catálogos de la DGII (funciones puras)
  lib/fiscal/                      Facturación fiscal: NCF, e-CF, 606/607/608, IT-1 y cierre Z (docs/impuestos-dgii.md)
  app/register · login · recuperar Alta de negocio, inicio de sesión y recuperar contraseña
  app/(panel)/{dashboard,venta,gastos,pedidos,inventario,reporte,catalogo,impuestos,ajustes}
  app/api/...                      Rutas; el business_id sale SOLO de la cookie verificada
```

## Velocidad del panel

- `useApi(url)` (`src/components/use-api.ts`, sobre `src/lib/cache.ts`) muestra de una vez lo último que se supo de una ruta y la
  vuelve a leer por detrás. Vive en la memoria de la pestaña: al recargar o cerrar sesión se borra y no queda nada en el equipo.
- Después de guardar algo, llama `reload()` (no se une a una lectura anterior al cambio).
- Las páginas de `(panel)` no deben traer datos del servidor: el menú las descarga completas por adelantado (`prefetch`) y se
  reutilizan hasta una hora (`staleTimes` en `next.config.ts`). Los datos van siempre por `/api`.
- En Reportes no se puede imprimir ni confirmar el cierre mientras las cifras se actualizan.

## Cómo funciona el multi-negocio

- Tablas: `users`, `businesses`, `business_members` (roles `OWNER` / `ADMIN` / `CASHIER`), `business_settings`,
  `business_integrations`. Todo lo operativo lleva `business_id NOT NULL` con llave foránea e índice por negocio.
- **Un solo turno abierto por negocio** (`UNIQUE (business_id, open_lock)`).
- La cookie `ordina_session` (`HttpOnly`, `SameSite=Lax`, `Secure` en producción, 7 días) lleva `userId`, `businessId` y `role`
  firmados con `SESSION_SECRET`. Cada ruta llama `requireBusinessSession(request)` y usa ese `businessId` en todos los
  `WHERE` / `INSERT`; nunca se acepta un `business_id` del navegador. En cada solicitud se comprueba en la base que el negocio
  esté activo, que la persona siga en él y que su sesión no se haya cerrado, y el rol que vale es el de ese momento.
- Permisos: `OWNER` y `ADMIN` administran catálogo, bancos, categorías, ajustes e integración, **anulan** ventas, gastos y
  abonos, y **cambian el inventario** (crear insumos, entradas, salidas, conteos e importar facturas). `CASHIER` vende, cobra
  pedidos y abonos, registra gastos, cierra turno y **ve** reportes e inventario sin poder cambiarlos. Va en el servidor
  (`requireRole`) y las pantallas esconden lo que no puede usar.
- Nombre, teléfono, dirección, moneda (por defecto `RD$`), canales activos y pie de recibo se leen del negocio en sesión.
- Pedidos web: cada negocio genera su `api_key` y su secreto en AJUSTES; el sitio manda `x-ordina-api-key` y
  `x-orders-webhook-secret` a `POST /api/integrations/app-orders` (y `GET /api/integrations/app-catalog`).

## Acceso y seguridad

**Registro.** `/register` guarda los datos pendientes y envía un código de 6 dígitos al correo; la cuenta y el negocio se
crean solo cuando se escribe el código. **Recuperar contraseña.** "¿Olvidaste tu contraseña?" (`/recuperar`) envía un código
y con él se crea una contraseña nueva; las sesiones que estaban abiertas se cierran.

- El código vence en 10 minutos, admite 5 intentos y un solo uso, y solo sirve en el navegador que lo pidió. En la base
  (`email_codes`) queda un HMAC, nunca el código. Límites: uno por minuto, 5 por hora y 10 por día por correo, 20 por hora por IP.
- La pantalla responde lo mismo exista o no la cuenta. Si alguien intenta registrar un correo que ya tiene cuenta, el aviso
  le llega por correo a su dueño.
- Las cuentas creadas antes de esto siguen entrando igual, sin confirmar nada.
- Contraseñas falladas (`src/lib/attempts.ts`): 5 en 15 minutos por cuenta y conexión, 20 por hora por cuenta y 50 por hora por
  conexión. Es una espera, no un bloqueo, y recuperar la contraseña la quita. Autorizar un descuento tiene el mismo límite por usuario.
- Una contraseña nueva no puede ser una de las 10,000 más usadas, una secuencia, una palabra obvia con números ni el nombre, correo o
  negocio de la persona (`src/lib/weak-password.ts`). Las que ya existían siguen sirviendo.
- **Dispositivo nuevo.** Escribir bien la contraseña en un navegador que Ordina no conoce no abre la sesión: manda un código de
  6 dígitos al correo de la cuenta (`POST /api/auth/login` responde 202 y `POST /api/auth/login/verify` lo termina). Con el código
  el navegador queda registrado (`auth_devices`, cookie `ordina_device` de 400 días, en la base solo un HMAC de su secreto), se
  avisa por correo «entraron desde un dispositivo nuevo» y el correo de la cuenta queda confirmado: así se confirman las cuentas
  de antes, la primera vez que entran. Las cuentas que entran con Google no pasan por el código, pero sí reciben el aviso.
- **Si el correo falla** y los dueños no pueden entrar: pon `ORDINA_LOGIN_CODE=off` en `.env.local` y `pm2 restart ordina`.
  Sin `RESEND_API_KEY` el código tampoco se pide.
- **Historial de actividad** (AJUSTES, solo dueño y administrador, `GET /api/audit`): quién anuló una venta, un gasto, un abono o
  un comprobante, autorizó un descuento, abrió o cerró turno, movió inventario, cambió productos, datos, ajustes, bancos o
  categorías, generó la llave de pedidos web, subió el certificado, o cerró sesiones. Tabla `audit_log` (migración 020): solo se
  agrega, ninguna ruta edita ni borra; guarda el nombre y el rol de ese momento, el motivo o un resumen corto, y nunca contraseñas,
  códigos, claves ni la IP. Se anota con `recordAudit` (`src/lib/audit.ts`), que no lanza errores; las acciones están en
  `src/lib/audit-labels.ts`. Una ruta nueva que anule, borre o configure algo debe anotarse.
- **AJUSTES → Seguridad de tu cuenta** lista los dispositivos (`GET /api/auth/devices`) y cierra uno (`DELETE /api/auth/devices/<id>`,
  vale desde la siguiente solicitud) o todos a la vez (`POST /api/auth/logout/all`, también del que lo pide). Cambiar la contraseña
  o cerrar todas las sesiones olvida los dispositivos: al volver a entrar se pide el código. Las sesiones abiertas antes de existir
  la lista no salen en ella; «Cerrar todas» las cierra.
- Los encabezados de seguridad están en `next.config.ts`. La política de contenido completa va en modo de aviso (Report-Only).
- El correo de alertas de cierre se confirma siempre con un código (5 por día y negocio), también si es el del dueño. Mientras no
  se confirme, la alerta le llega al dueño. Máximo 10 alertas por día y negocio.
- La IP sale de `cf-connecting-ip` (Cloudflare). Para que nadie la invente entrando directo a la IP del servidor, deja los
  puertos 80 y 443 abiertos solo a las IPs de Cloudflare (Azure → máquina virtual → Redes → reglas de puerto de entrada).

**Continuar con Google.** Sirve para entrar y para registrar un negocio (solo falta escribir su nombre). El servidor cambia el
código por el `id_token` y comprueba firma, emisor, destinatario, fecha y `nonce`; usa `state` y PKCE. La cuenta se reconoce por
`google_sub`, no por el correo. Qué pasa según el correo de Google:

| Caso | Resultado |
|---|---|
| Google ya conectado a una cuenta | Entra. |
| El correo no tiene cuenta | Pide el nombre del negocio y crea la cuenta. Si no es Gmail ni Google Workspace, antes confirma el correo con un código. |
| Ya hay una cuenta que confirmó su correo con un código, y es Gmail o Workspace | Se conecta sola, entra y avisa por correo. |
| Ya hay una cuenta sin correo confirmado (las de antes), o el correo no es de Gmail ni Workspace | Pide **una vez** la contraseña de esa cuenta (o recuperarla por correo) y ahí se conecta. |
| La cuenta ya está conectada a otro Google | No entra con ese; hay que usar la contraseña. |

Así, si alguien se registró antes con un correo ajeno, el dueño del correo no termina dentro de esa cuenta: al recuperar la
contraseña se queda con ella y saca al otro. Quien se registra con Google no tiene contraseña; si la necesita (por ejemplo, para
autorizar descuentos de más de 5 %) la crea en `/recuperar`.

**Turnstile.** Registro, login y recuperar contraseña muestran la verificación de Cloudflare, y el servidor valida cada token
con Cloudflare antes de revisar la contraseña o enviar un código, también al pedir otro. Hacen falta las dos claves: si falta
alguna, en producción esos formularios se rechazan y en local funcionan sin verificación. Si Cloudflare no responde, el formulario no pasa
(se puede entrar con Google o intentar de nuevo).

### Qué hay que crear

Las claves van en `/var/www/ordina/.env.local` del servidor (y en tu `.env.local` para probar), con estos nombres exactos y sin
`NEXT_PUBLIC_`. Nunca en el repositorio. Después de cambiarlas: `pm2 restart ordina`.

**Resend** (correos):

1. Crea la cuenta en <https://resend.com> y en **Domains → Add Domain** agrega `ordinapos.com`.
2. Copia en Cloudflare → DNS los registros que muestra Resend (SPF, DKIM y el MX de rebotes), como **DNS only** (nube gris), y
   espera a que el dominio diga **Verified**.
3. En **API Keys** crea una con permiso **Sending access** y ponla en `RESEND_API_KEY`.
4. Pon `AUTH_FROM_EMAIL=Ordina <acceso@ordinapos.com>`. Con el remitente de prueba `onboarding@resend.dev` los códigos no
   llegan a los clientes: hace falta el dominio verificado.

**Google** (<https://console.cloud.google.com>):

1. Crea un proyecto y, en **Google Auth Platform → Branding**, pon el nombre Ordina, el correo de soporte y el dominio
   autorizado `ordinapos.com`. En **Audience** elige **External** y publica la app (**In production**); en modo de prueba solo
   entran los usuarios de la lista. Los permisos que usa (`openid`, `email`, `profile`) no son sensibles.
2. En **Clients → Create client → Web application** agrega estas URI de redirección, exactas:
   - `https://ordinapos.com/api/auth/google/callback`
   - `http://localhost:3000/api/auth/google/callback` (para probar en local)

   No hace falta "Authorized JavaScript origins".
3. Pon `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`, y en producción `PUBLIC_APP_URL=https://ordinapos.com` (sin barra final):
   de ahí sale la dirección de vuelta. Sin las dos claves de Google, el botón no aparece.

**Cloudflare Turnstile** (<https://dash.cloudflare.com> → **Turnstile → Add widget**):

1. Modo **Managed**. En **Hostnames** agrega `ordinapos.com` (cubre también `www`). No agregues `localhost` ahí: para probar en
   local usa las claves de prueba de `.env.example`.
2. Pon la **Site Key** en `TURNSTILE_SITE_KEY` y la **Secret Key** en `TURNSTILE_SECRET_KEY`. Se leen al arrancar: no hace falta
   volver a compilar.

Sin `RESEND_API_KEY`, en producción el registro y la recuperación responden que no están disponibles; en `npm run dev` el
código sale en la consola del servidor.

## Subir documentos en vez de escribir (OCR)

En **CATÁLOGO**, **GASTOS** e **INVENTARIO** hay un botón para subir una foto o un PDF (menú, lista de precios,
factura, recibo o conduce). Ordina lo lee con Google Cloud Vision (`src/lib/google-vision.ts`), ordena el texto en
productos, cantidades y montos (`src/lib/ocr-text.ts`) y muestra lo leído para revisarlo antes de guardar; nunca guarda nada solo.

- **Catálogo:** crea los productos nuevos y actualiza el precio de los que ya existen (`POST /api/catalog/import`).
- **Gastos:** llena el formulario (descripción, monto, categoría); la persona elige el origen y guarda.
- **Inventario:** cada línea va a un insumo existente o crea uno nuevo, y registra la entrada (`POST /api/inventory/import`).
- **Desde el teléfono:** "Desde el teléfono" muestra un código QR con un enlace de un solo uso (`/subir/<token>`,
  20 minutos, solo se guarda su hash en `document_scans`). El teléfono toma la foto sin iniciar sesión y la computadora
  recibe los datos sola. En local, el teléfono debe estar en el mismo Wi-Fi; en producción pon `PUBLIC_APP_URL`.
- Las fotos se achican en el navegador antes de subir (máximo 4 MB). De un PDF se leen las primeras 5 páginas (límite de
  Google). Ordina no guarda el archivo: solo lo lee.
- Necesita `GOOGLE_VISION_CREDENTIALS`. Sin ella, los botones no aparecen y todo lo demás funciona igual.

**Conectar Google Cloud Vision** (<https://console.cloud.google.com>, sirve el mismo proyecto de "Continuar con Google"):

1. **Facturación:** vincula una cuenta de facturación al proyecto. Las primeras 1,000 páginas de cada mes son gratis; después,
   US$1.50 por cada 1,000 ([precios](https://cloud.google.com/vision/pricing)). Cada foto cuenta como una página.
2. **APIs y servicios → Biblioteca:** busca **Cloud Vision API** y pulsa **Habilitar**.
3. **IAM y administración → Cuentas de servicio → Crear cuenta de servicio**, con el nombre `ordina-vision` y sin ningún rol.
4. Entra en esa cuenta → **Claves → Agregar clave → Crear clave nueva → JSON**. Se descarga un archivo: es secreto, no se
   manda por chat ni se sube al repositorio.
5. En el portal de Azure, máquina virtual → **Operaciones → Ejecutar comando → RunShellScript**, corre esto con el
   contenido completo del archivo en el lugar indicado:

   ```bash
   cat > /tmp/vision.json <<'FIN'
   PEGA AQUÍ TODO EL CONTENIDO DEL ARCHIVO
   FIN
   V=VERSIÓN_COMPLETA
   curl -fsSL https://raw.githubusercontent.com/yonnmee/ordina/$V/scripts/conectar-vision.sh | bash
   curl -fsSL https://raw.githubusercontent.com/yonnmee/ordina/$V/scripts/publicar.sh | bash -s $V
   ```

   `conectar-vision.sh` prueba la clave con Google, la guarda en `.env.local` solo si funciona, borra el archivo temporal y
   dice qué falta si algo falla.

No se usa una API key porque Google no las acepta para leer PDF.

## Correr en local

1. **Base de datos (MySQL 8.0.20 o más nuevo / TiDB).** Base nueva:

   ```bash
   mysql -u root -p < db/schema.sql
   ```

   La app también crea y migra sola, al arrancar, lo que falte (necesita permisos `CREATE`, `ALTER`, `INDEX`, `REFERENCES`).
   Usuario recomendado:

   ```sql
   CREATE USER 'ordina'@'%' IDENTIFIED BY 'una-contraseña';
   GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES ON ordina.* TO 'ordina'@'%';
   ```

   > Si el servidor no es local (por ejemplo TiDB Cloud) la app usa TLS automáticamente.
   > `DATABASE_SSL=false` lo desactiva; `DATABASE_SSL=true` lo fuerza.

2. **Variables de entorno.** Copia `.env.example` a `.env.local`: `DATABASE_URL` y `SESSION_SECRET` (obligatorios; el secreto, de 32 caracteres o más, o la app no arranca).

3. **Instala y arranca:**

   ```bash
   npm install
   npm run dev      # http://localhost:3000  → /register para crear tu negocio
   ```

   Otros comandos: `npm run build`, `npm start`, `npm run typecheck`, `npm test`.

   Pruebas con base y con pantallas (necesitan Docker; nunca usan `DATABASE_URL`):

   ```bash
   npm run base:pruebas     # MySQL de pruebas en el puerto 3307
   npm run test:db          # ventas, turnos y permisos contra esa base
   npx playwright install chromium   # solo la primera vez
   npm run test:pantallas   # cada pantalla en teléfono y computadora
   ```

4. **(Opcional) Sandra como negocio demo.** Genera el hash, pégalo en el seed y córrelo:

   ```bash
   node scripts/hash-password.mjs "una-contraseña-larga"
   mysql -u root -p < db/seeds/demo_sandra_empanadas.sql
   ```

## Publicar en el servidor

Ordina corre con `pm2` en una máquina virtual de Azure, en `/var/www/ordina`, detrás de Cloudflare. Subir a GitHub no la
actualiza sola. En el [portal de Azure](https://portal.azure.com), abre la máquina virtual → **Operaciones → Ejecutar comando →
RunShellScript** y corre, con la versión que quieres publicar:

```bash
V=VERSIÓN_COMPLETA
curl -fsSL https://raw.githubusercontent.com/yonnmee/ordina/$V/scripts/publicar.sh | bash -s $V
```

La versión son las 40 letras y números del commit: se copian con el botón de copiar en
[la lista de cambios de `main`](https://github.com/yonnmee/ordina/commits/main). El script y el código salen de esa versión exacta,
así que un cambio posterior en `main` no llega al servidor sin que lo indiques. Descargar, instalar y compilar lo hace el usuario
de la app, nunca root. Para volver atrás, revierte el cambio en GitHub y publica la versión nueva.

Al arrancar aplica las migraciones que falten. `SESSION_SECRET` debe tener 32 caracteres o más: si no, la app no arranca
(el script lo revisa antes de tocar nada). Cambiarlo cierra las sesiones abiertas. Al final muestra la demora con la base y el
tamaño de la máquina.

## Base que ya tenía datos de un solo negocio

1. Corre el seed de Sandra (crea su usuario y negocio con slug `sandra-empanadas`).
2. Define `LEGACY_BUSINESS_SLUG=sandra-empanadas` y `SESSION_SECRET` en el `.env.local` del servidor y reinicia la app: al arrancar, la app pasa
   todos los datos anteriores a ese negocio y deja `business_id` obligatorio. (También puedes correr a mano
   `db/migrations/009_multitenant.sql`.)
3. Entra con el correo y la contraseña del seed. El login anterior con `ADMIN_PASSWORD` ya no existe.
4. El sitio web de Sandra puede seguir con `WEB_ORDERS_SECRET` mientras no cambie a su llave propia (AJUSTES → Integración).

## Cómo se usa

| Vista | Qué hace |
|---|---|
| Encabezado | En computadora: negocio y usuario (Ajustes, Soporte y Salir), turno, **Actualizar** (vuelve a leer la pantalla), buscador de funciones (`Ctrl+K` o `/`; también busca en ventas y gastos), tema, avisos (turno sin abrir, pedidos vencidos, stock bajo) y botón **+** (venta, pedido, gasto o insumo). En móvil: título de la sección, turno, buscador y avisos. |
| Navegación | Las secciones viven en `src/lib/navigation.ts` (menú, buscador y permisos salen de ahí). En computadora, menú lateral con el botón **Cobrar**, lo del día a día (Inicio, Gastos, Pedidos, Catálogo, Flujo de caja y Reportes) y **Operaciones** (Inventario, Impuestos, Mi negocio y Ajustes); solo Mi negocio se despliega, y lo que está dentro de otra pantalla (Transacciones, las pestañas de Impuestos) también sale en el buscador. Se puede dejar solo en iconos u ocultar, y **Tamaño** agranda toda la interfaz (se recuerda en el dispositivo). En móvil, barra inferior con Inicio, Gastos, **Cobrar**, Pedidos y **Más** (el menú completo). |
| **INICIO** (`/dashboard`) | Franja con el saludo, buscador y avance con la DGII; lo vendido hoy, ayer y en 7 días, el mes y lo que deben; qué atender y últimas ventas. En **Más detalles**, con su selector de período: cinco indicadores (por cobrar, ventas, pedidos por cobrar, utilidades —o balance, si falta algún costo— y clientes), ingresos vs gastos, por cobrar según antigüedad, mejores clientes o más vendidos, gastos por categoría, y cuentas y cajas. Solo lee `/api/reports`, `/api/orders`, `/api/sales`, `/api/inventory`, `/api/banks` y `/api/fiscal/onboarding`. La tendencia compara con los mismos días del período anterior ("Hoy" no la muestra). **Pagado** son las ventas cobradas; **Causado** les suma lo que falta por cobrar de los pedidos, en la fecha en que se tomaron. La antigüedad se cuenta desde la entrega. Los clientes salen de los pedidos (los 300 más recientes) y de las ventas de VENTA con cliente anotado; las de mostrador anteriores a la migración 010 no tienen cliente. De los bancos se muestra lo recibido en el turno, no el saldo: la app no lo guarda. |
| **CERTIFICACIÓN DGII** (`/certificacion`, dueño y administradores) | Los ocho pasos para que la DGII autorice al negocio a emitir e-CF. El certificado y las secuencias los marca Ordina; los demás se marcan a mano (`business_settings`, `dgii_step_*`) y no cambian el modo ni el ambiente fiscal. |
| **TRANSACCIONES** (`/transacciones`, dentro de Reportes) | Ventas y gastos juntos, agrupados por día, con filtro y búsqueda. Lee los últimos 7 turnos y permite ver los anteriores. |
| **FLUJO DE CAJA** (`/flujo-de-caja`) | Abrir turno y ver su cuadre en vivo; lo que entró y salió en el período, por día, y el efectivo de cada turno. |
| **VENTA** | Productos activos por categoría, producto libre, canal (Mostrador y los que el negocio active), **cliente** (obligatorio en Mostrador, opcional en WhatsApp; `sales.customer_name`), pago en efectivo, transferencia o mixto, nota, **descuento** (hasta 5 % libre; de 6 % a 10 % con la contraseña del admin; máximo 10 %) y lista de ventas del turno con **Anular**. |
| **GASTOS** | Registrar gasto (descripción, categoría, Caja / Transferencia, monto) y lista del turno con **Anular**. Se puede crear una categoría nueva desde el formulario. |
| **PEDIDOS** | Pedidos de Mostrador y de la App (el origen se guarda en `orders.channel`, pero no se muestra): filtros por estado, columnas de ancho ajustable, **+ Nuevo pedido** (cliente, teléfono, entrega, productos, abono, nota) y botones para avanzar Pendiente → Preparando → Listo → Entregado o **Cancelar**. Marcar como entregado necesita turno abierto. Al entregar se registra **una** venta pagada en el turno abierto (efectivo, transferencia o mixto) y queda en `orders.sale_id`; con "Ya cobrado" no se crea otra venta. **Abono:** entra en el turno en que se recibe (efectivo, tarjeta o transferencia; necesita turno abierto) y al cobrar solo se pide el resto. Se registra al crear el pedido o desde sus datos, se anula mientras su turno siga abierto y, al cancelar, se elige si se devuelve (sale del turno abierto) o se queda en el negocio. |
| **INVENTARIO** | Insumos y productos en una sola lista (filtro **Todo**, **Insumos** o **Productos**); de cada producto con receta dice para cuántas unidades alcanzan los insumos. Existencias, mínimo y aviso de stock bajo. Registrar **Entrada** (`purchase`), **Salida** (`waste`) o **Conteo físico** (`adjustment`, guarda la diferencia); cada uno escribe en `inventory_movements` y actualiza `inventory_items.stock_qty` en una transacción, sin dejar existencias negativas. Las ventas descuentan solas los insumos de la receta (`sale`) y al anularlas vuelven. **+ Nuevo insumo**. |
| **REPORTE** | Elegir un turno o un **rango de fechas** (Desde – Hasta, suma todos los turnos de esas fechas; máximo un año), KPIs, gráficas, CSV, imprimir y confirmar el cierre. |
| **IMPUESTOS** (`/impuestos`, dueño y administradores) | Comprobantes emitidos (serie B o e-CF), notas y anulaciones; compras con comprobante; XML de proveedores; 606, 607, 608 y apoyo del IT-1; cierre Z; envíos y contingencia; configuración fiscal. Todo está explicado en `docs/impuestos-dgii.md`. Sin datos fiscales, VENTA funciona igual que siempre. |
| **AJUSTES** (antes CONFIGURACIÓN; `/configuracion` redirige a `/ajustes`) | Datos del negocio (nombre, teléfono, moneda, canales, pie de recibo), bancos, categorías de gastos e integración de pedidos web. Los productos se administran en **CATÁLOGO**; **INICIO** muestra los primeros pasos mientras el negocio está vacío. |

Nada se borra: ventas y gastos se **anulan** con un motivo, y los productos se **desactivan**.

## Diseño

Blanco y aireado, con un solo azul de marca: menú lateral blanco con iconos en cuadritos, lienzo casi blanco
(`#F5F8FD`) y tarjetas blancas de 16 px con borde fino `#E1E9F5` y sombra suave; campos y botones de 12 px y controles
de elegir en píldora. Azul `#0866E8` para acciones e ingresos, azul marino `#082347` para títulos, cian `#16BCEB` para
acentos, rojo `#E74450` para gastos y vencido, verde `#08B88A` para lo cobrado y ámbar `#E6A23C` para stock bajo.
Letra Segoe UI y, donde no exista, la del sistema; los montos llevan la clase `tabular-nums`.

- Variables: `src/app/globals.css`. Los colores de marca (`--ordina-*`, `--surface`, `--text-*`…) se definen una vez;
  los componentes usan las clases `pos-*`, que salen de ellos. `brand-band` es la franja azul intensa y `brand-wash`
  el fondo pálido de las páginas sin sesión.
- Componentes comunes: `src/components/ui.tsx` (`Card`, `Kpi`, `Badge`, `Button`, `Segmented`, `SearchInput`, `Modal`,
  `EmptyState`, `PageAction`…). `cx` e `IconTile` están en `base.tsx`, que también sirve en componentes del servidor.
  Iconos: `lucide-react`.
- Menú: completo desde 1024 px, solo iconos desde 768 px y barra inferior en móvil (`src/components/nav.tsx`).
- Entrada (`/login`): acceso arriba de todo, funciones, planes, comparativa y preguntas (`src/components/landing/`).
  Los ejemplos se pueden usar (caja, cierre, lectura de factura y una pestaña por función): son datos inventados que
  viven solo en la página; no llaman a la API ni guardan nada.
- Movimiento: clases `anim-*` en `globals.css` y `useRollingNumber` en `src/components/motion.tsx`. Responde a un toque
  o a un dato nuevo, dura menos de medio segundo y se apaga si la persona pidió menos movimiento en su equipo.
  Los precios de los planes están solo en `src/lib/plans.ts`; la app no cobra en línea ni limita funciones por plan.
- Google: solo puede mostrar la página de entrada, en `https://ordinapos.com/`. Todo lo demás hereda `noindex` de
  `src/app/layout.tsx`. El mapa del sitio (`src/app/sitemap.ts`) lista solo lo que se puede mostrar.

## Reglas importantes

- Montos en centavos enteros. Lo que se escribe en la moneda del negocio se convierte desde el texto
  (`"75.5"` → `7550`), con máximo 2 decimales (`src/lib/money.ts`).
- Todo en UTC en la base de datos (pool con `timezone: 'Z'` y `time_zone = '+00:00'`); las horas
  se muestran en `America/Santo_Domingo`. La fecha del turno (`business_date`) es la de Santo Domingo.
- Los UUID de `shifts`, `sales`, `sale_items`, `expenses` y `shift_closings` se generan en el
  servidor con `crypto.randomUUID()`.
- El precio de los productos de catálogo lo toma el servidor de `catalog_items`; el navegador
  solo manda id y cantidad.
- El cierre recalcula todos los montos en el servidor, dentro de una transacción que bloquea el
  turno. Del navegador solo llegan `closed_by`, `counted_cash_cents` y `closing_note`.
  `closed_by` es un nombre: solo letras, sin números (`src/lib/person-name.ts`).
- Ventas, gastos y anulaciones solo se aceptan en el turno abierto (lo controla la app; la base de
  datos todavía no lo impide).
- Los `id` de pedidos e inventario usan `utf8mb4_bin`; por eso la app los une con `sales` y `catalog_items` con `IN (?)` en lugar de `JOIN`.
- Un pedido entregado y cobrado cuenta como venta del turno (REPORTE y cierre); el pedido en sí no suma
  dinero, así el ingreso no se cuenta dos veces.
- El abono (`order_deposits`) es dinero recibido, no una venta. Al cobrar sale una sola venta por el total, y
  `sales.prepaid_*` dice qué parte ya había entrado: Ventas totales = efectivo + transferencia del turno + pagado antes con abono,
  y efectivo esperado = fondo + ventas en efectivo + abonos en efectivo − gastos de caja. Los abonos anotados antes de la 016 no
  tienen turno ni método: no suman en ninguna caja, pero sí se restan al cobrar. Un abono que no se devuelve queda en la caja, no en ventas.
- Una venta sin comprobante fiscal tiene un recibo simple (`src/lib/sale-receipt.ts`) para imprimir o abrir en WhatsApp; la app no
  envía mensajes sola. El WhatsApp de soporte de Ordina está en `src/lib/support.ts`.
- Balance neto del día = ventas pagadas − gastos activos, igual que `db/queries/daily_report.sql`.

## Recetas, costos y utilidades

- En **CATÁLOGO → Editar** cada producto acepta un **costo por unidad** y una **receta**: insumos, cantidad y cuántas unidades
  salen con esas cantidades. El costo escrito a mano manda; si está vacío se usa el de la receta. Solo lo ven dueño y administradores.
- El costo de un insumo es el último conocido: el de la última entrada con costo o el que se escriba en la receta.
- Al registrar una venta (VENTA o cobro de un pedido), `applySaleCosts` guarda en `sale_items.unit_cost_cents` lo que costaba el
  producto y descuenta los insumos en la misma transacción. **Nunca frena la venta**: si no alcanza, la existencia queda en negativo
  y INVENTARIO lo avisa. Sin receta no se descuenta nada. Las fracciones menores de 0.01 se acumulan en `inventory_items.pending_usage`.
- **Cada negocio elige en AJUSTES → "Cómo calcular tus utilidades"** (`business_settings.product_costs`): **ventas menos gastos**, como
  empieza todo negocio, o **con el costo de cada producto**. Con la primera no se piden ni se muestran costos, y las compras de insumos
  se restan como cualquier gasto; las recetas siguen descontando inventario. Cambiar de opción no borra los costos. Lo que sigue es para la segunda.
- Utilidades = ventas − costo de lo vendido − gastos, sin las categorías marcadas **Compra de insumos** (AJUSTES), que ya van en el
  costo. Si a algún producto vendido le falta el costo, INICIO muestra **Balance** (ventas − gastos) y dice cuántos faltan.
- Las ventas sin costo guardado (de antes) usan el costo actual del producto. Los productos libres no llevan costo: se avisa cuánto suman.
- El ITBIS no se separa: si el negocio lo cobra, está dentro de las ventas y de las utilidades.

## Tope de lecturas

Cada negocio puede leer 30 documentos al día y todos juntos, 500. Se cambia con `ORDINA_SCAN_DAILY_LIMIT` y
`ORDINA_SCAN_TOTAL_DAILY_LIMIT` (`src/lib/scan-usage.ts`). Las lecturas que fallan también cuentan, porque se cobran.

## Limitaciones conocidas

Sin invitaciones ni gestión de miembros (solo el dueño que se registra), y la zona horaria es fija (`America/Santo_Domingo`).
Se usa `scrypt` de `node:crypto` y un JWT HS256 propio en lugar de `bcrypt`/`argon2`/`jose`, para no añadir dependencias.

## API

Todas las rutas piden sesión (`requireBusinessSession`), salvo `/api/auth/*` y `/api/integrations/*` (estas usan la llave del negocio).

| Método y ruta | Uso |
|---|---|
| `POST /api/auth/login` · `POST /api/auth/logout` | Entrada y salida (cookie `HttpOnly` firmada, 7 días). |
| `POST /api/auth/login/verify` | Entrada desde un dispositivo nuevo: con el código del correo abre la sesión y registra el dispositivo. |
| `GET /api/audit?offset=0` | Historial de actividad del negocio, de 30 en 30. Solo OWNER y ADMIN. |
| `GET /api/auth/devices` · `DELETE /api/auth/devices/<id>` | Dispositivos de la cuenta · cierra uno. Piden sesión. |
| `POST /api/auth/logout/all` | Cierra la sesión de la cuenta en todos los equipos. Pide sesión. |
| `POST /api/auth/register` · `POST /api/auth/register/verify` | Alta de negocio: envía el código · con el código crea la cuenta y entra. |
| `POST /api/auth/password/forgot` · `POST /api/auth/password/reset` | Recuperar contraseña: envía el código · con el código guarda la nueva y entra. |
| `GET /api/auth/google` · `GET /api/auth/google/callback` · `POST /api/auth/google/register` | Manda a Google · vuelta de Google · nombre del negocio para crear la cuenta. |
| `POST /api/auth/code/resend` | Otro código para el mismo registro o recuperación (anula el anterior). |
| `GET/PUT /api/business` · `GET/POST /api/business/integration` | Datos del negocio · llave de pedidos web (el secreto se muestra una sola vez). |
| `GET /api/shifts` · `POST /api/shifts` | Lista de turnos · abrir turno. |
| `GET /api/shifts/current` | Turno abierto con su cuadre en vivo. |
| `POST /api/shifts/:id/close` | Cerrar turno. |
| `GET /api/sales?shift_id=` · `POST /api/sales` | Ventas del turno · registrar venta. |
| `GET /api/sales/recent` | Las 5 ventas más recientes de cualquier turno, con las anuladas. |
| `POST /api/sales/:id/void` | Anular venta (`void_reason`). |
| `GET /api/sales/:id/receipt` | Recibo simple: ticket, `?format=pdf` o `?format=json` (texto para WhatsApp). |
| `GET /api/expenses?shift_id=` · `POST /api/expenses` | Gastos del turno · registrar gasto. |
| `POST /api/expenses/:id/void` | Anular gasto (`void_reason`). |
| `GET /api/catalog[?active=1]` · `POST /api/catalog` · `PATCH /api/catalog/:id` | Catálogo. |
| `GET/POST /api/categories/product` · `GET/POST /api/categories/expense` | Categorías (`?active=1` para solo activas). |
| `PATCH /api/categories/:tipo/:id` | Renombrar o activar / desactivar una categoría. |
| `GET /api/orders` · `POST /api/orders` | Pedidos recientes (activos primero) · crear pedido con sus líneas. |
| `POST /api/orders/:id/state` · `/method` · `/payment` | Cambiar estado, método de pago y cobrar el pedido. |
| `POST /api/orders/:id/deposits` · `/deposits/:abono/void` | Registrar un abono · anularlo (`void_reason`). |
| `GET /api/inventory` · `POST /api/inventory` | Insumos y últimos movimientos · crear insumo. |
| `POST /api/inventory/:id/movements` | Entrada, salida o conteo físico. |
| `GET /api/reports?shift_id=&channel=` · `GET /api/reports?from=&to=&channel=` | Reporte de un turno o de un rango de fechas (cuadre, canal, categorías, productos, por hora o por día). |
| `GET /api/reports/csv` (mismos parámetros) | El mismo reporte en CSV. |
| `/api/fiscal/*` | Facturación fiscal: `profile`, `certificate`, `sequences`, `customers`, `receipts`, `purchases`, `received`, `exports/{606,607,608}`, `it1`, `z-report`, `contingency`, `sync`, `cron` y `onboarding` (avance de los ocho pasos ante la DGII, solo `OWNER`/`ADMIN`). Cada ruta explica su cuerpo en el código. |

## Pendiente a propósito

Fallas del esquema que quedan para después: `daily_report.sql` toma el último turno y no el
elegido, la base de datos acepta ventas y gastos en un turno ya cerrado, y `shift_closings` no
comprueba que la diferencia cuadre con lo contado.
