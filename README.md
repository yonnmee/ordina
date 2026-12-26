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
  seeds/demo_sandra_empanadas.sql  Sandra como primer usuario/negocio, con su catálogo
scripts/hash-password.mjs          Hash scrypt para el seed
src/
  proxy.ts                         Protege páginas y /api/* (cookie firmada)
  lib/session-token.ts · password.ts · auth.ts   Sesión (JWT HS256) y requireBusinessSession(request)
  lib/business.ts · integrations.ts · settings.ts   Negocio, llaves de pedidos web y ajustes por negocio
  lib/schema.ts                    Crea y migra tablas al arrancar (idempotente)
  lib/{catalog,sales,orders,queries,...}.ts   Consultas: todas reciben businessId
  lib/dgii.ts                      Catálogos de la DGII (funciones puras)
  lib/fiscal/                      Facturación fiscal: NCF, e-CF, 606/607/608, IT-1 y cierre Z (docs/impuestos-dgii.md)
  app/register · login             Alta de negocio e inicio de sesión
  app/(panel)/{dashboard,venta,gastos,pedidos,inventario,reporte,catalogo,impuestos,ajustes}
  app/api/...                      Rutas; el business_id sale SOLO de la cookie verificada
```

## Cómo funciona el multi-negocio

- Tablas: `users`, `businesses`, `business_members` (roles `OWNER` / `ADMIN` / `CASHIER`), `business_settings`,
  `business_integrations`. Todo lo operativo lleva `business_id NOT NULL` con llave foránea e índice por negocio.
- **Un solo turno abierto por negocio** (`UNIQUE (business_id, open_lock)`).
- La cookie `ordina_session` (`HttpOnly`, `SameSite=Lax`, `Secure` en producción, 7 días) lleva `userId`, `businessId` y `role`
  firmados con `SESSION_SECRET`. Cada ruta llama `requireBusinessSession(request)` y usa ese `businessId` en todos los
  `WHERE` / `INSERT`; nunca se acepta un `business_id` del navegador.
- Permisos: `OWNER` y `ADMIN` administran catálogo, bancos, categorías, ajustes e integración; `CASHIER` vende, registra
  gastos, maneja pedidos y cierra turno.
- Nombre, teléfono, dirección, moneda (por defecto `RD$`), canales activos y pie de recibo se leen del negocio en sesión.
- Pedidos web: cada negocio genera su `api_key` y su secreto en AJUSTES; el sitio manda `x-ordina-api-key` y
  `x-orders-webhook-secret` a `POST /api/integrations/app-orders` (y `GET /api/integrations/app-catalog`).

## Subir documentos en vez de escribir (OCR)

En **CATÁLOGO**, **GASTOS** e **INVENTARIO** hay un botón para subir una foto o un PDF (menú, lista de precios,
factura, recibo o conduce). Ordina lo lee con Claude (visión + salida JSON estructurada, `src/lib/ocr.ts`) y muestra
lo leído para revisarlo antes de guardar; nunca guarda nada solo.

- **Catálogo:** crea los productos nuevos y actualiza el precio de los que ya existen (`POST /api/catalog/import`).
- **Gastos:** llena el formulario (descripción, monto, categoría); la persona elige el origen y guarda.
- **Inventario:** cada línea va a un insumo existente o crea uno nuevo, y registra la entrada (`POST /api/inventory/import`).
- **Desde el teléfono:** "Desde el teléfono" muestra un código QR con un enlace de un solo uso (`/subir/<token>`,
  20 minutos, solo se guarda su hash en `document_scans`). El teléfono toma la foto sin iniciar sesión y la computadora
  recibe los datos sola. En local, el teléfono debe estar en el mismo Wi-Fi; en producción pon `PUBLIC_APP_URL`.
- Necesita `ANTHROPIC_API_KEY` en el servidor (en Azure App Service → Configuración → Variables de entorno). Las fotos se achican en el
  navegador antes de subir (máximo 4 MB). El archivo no se guarda: solo se lee.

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

2. **Variables de entorno.** Copia `.env.example` a `.env.local`: `DATABASE_URL` y `SESSION_SECRET` (obligatorios).

3. **Instala y arranca:**

   ```bash
   npm install
   npm run dev      # http://localhost:3000  → /register para crear tu negocio
   ```

   Otros comandos: `npm run build`, `npm start`, `npm run typecheck`, `npm test`.

4. **(Opcional) Sandra como negocio demo.** Genera el hash, pégalo en el seed y córrelo:

   ```bash
   node scripts/hash-password.mjs "una-contraseña-larga"
   mysql -u root -p < db/seeds/demo_sandra_empanadas.sql
   ```

## Base que ya tenía datos de un solo negocio

1. Corre el seed de Sandra (crea su usuario y negocio con slug `sandra-empanadas`).
2. Define `LEGACY_BUSINESS_SLUG=sandra-empanadas` y `SESSION_SECRET` en la configuración de Azure y reinicia la app: al arrancar, la app pasa
   todos los datos anteriores a ese negocio y deja `business_id` obligatorio. (También puedes correr a mano
   `db/migrations/009_multitenant.sql`.)
3. Entra con el correo y la contraseña del seed. El login anterior con `ADMIN_PASSWORD` ya no existe.
4. El sitio web de Sandra puede seguir con `WEB_ORDERS_SECRET` mientras no cambie a su llave propia (AJUSTES → Integración).

## Cómo se usa

| Vista | Qué hace |
|---|---|
| Encabezado | En computadora: botón **+** (venta, pedido, gasto o insumo), buscador (abre Transacciones con lo escrito), turno, avisos (turno sin abrir, pedidos vencidos, stock bajo), negocio y menú de usuario. En móvil: título de la sección, turno, avisos y usuario. |
| Navegación | En computadora, menú lateral: Inicio, Pedidos, Catálogo, Transacciones, Flujo de caja y Reportes; en Operación, Impuestos, Inventario y Ajustes. En móvil, barra inferior con Inicio, Pedidos, Catálogo, Reportes y **Más** (el resto). Venta y Gastos se abren con los botones de Inicio o con **+**. |
| **INICIO** (`/dashboard`) | Saludo según la hora a quien abrió el turno, botones **Venta** (verde) y **Gasto** (rojo), cinco indicadores (por cobrar, ventas, pedidos por cobrar, utilidades y clientes), ingresos vs gastos, por cobrar según antigüedad, mejores clientes o más vendidos, gastos por categoría, y cuentas y cajas. Solo lee `/api/reports`, `/api/orders`, `/api/sales` y `/api/banks`. La tendencia compara con los mismos días del período anterior ("Hoy" no la muestra). **Pagado** son las ventas cobradas; **Causado** les suma lo que falta por cobrar de los pedidos, en la fecha en que se tomaron. La antigüedad se cuenta desde la entrega. Los clientes salen de los pedidos (los 300 más recientes) y de las ventas de VENTA con cliente anotado; las de mostrador anteriores a la migración 010 no tienen cliente. De los bancos se muestra lo recibido en el turno, no el saldo: la app no lo guarda. |
| **TRANSACCIONES** (`/transacciones`) | Ventas y gastos juntos, agrupados por día, con filtro y búsqueda. Lee los últimos 7 turnos y permite ver los anteriores. |
| **FLUJO DE CAJA** (`/flujo-de-caja`) | Abrir turno y ver su cuadre en vivo; lo que entró y salió en el período, por día, y el efectivo de cada turno. |
| **VENTA** | Productos activos por categoría, producto libre, canal (Mostrador y los que el negocio active), **cliente** (obligatorio en Mostrador, opcional en WhatsApp; `sales.customer_name`), pago en efectivo, transferencia o mixto, nota, **descuento** (hasta 5 % libre; de 6 % a 10 % con la contraseña del admin; máximo 10 %) y lista de ventas del turno con **Anular**. |
| **GASTOS** | Registrar gasto (descripción, categoría, Caja / Transferencia, monto) y lista del turno con **Anular**. Se puede crear una categoría nueva desde el formulario. |
| **PEDIDOS** | Pedidos de Mostrador y de la App: filtros por estado y origen, columnas de ancho ajustable, **+ Nuevo pedido** (cliente, teléfono, entrega, productos, abono, nota) y botones para avanzar Pendiente → Preparando → Listo → Entregado o **Cancelar**. Al entregar se registra **una** venta pagada en el turno abierto (efectivo, transferencia o mixto) y queda en `orders.sale_id`; con "Ya cobrado" no se crea otra venta. El abono es informativo. |
| **INVENTARIO** | Existencias, mínimo y aviso de stock bajo. Registrar **Entrada** (`purchase`), **Salida** (`waste`) o **Conteo físico** (`adjustment`, guarda la diferencia); cada uno escribe en `inventory_movements` y actualiza `inventory_items.stock_qty` en una transacción, sin dejar existencias negativas. **+ Nuevo insumo**. |
| **REPORTE** | Elegir un turno o un **rango de fechas** (Desde – Hasta, suma todos los turnos de esas fechas; máximo un año) y canal, KPIs, gráficas, CSV, imprimir y confirmar el cierre. |
| **IMPUESTOS** (`/impuestos`, dueño y administradores) | Comprobantes emitidos (serie B o e-CF), notas y anulaciones; compras con comprobante; XML de proveedores; 606, 607, 608 y apoyo del IT-1; cierre Z; envíos y contingencia; configuración fiscal. Todo está explicado en `docs/impuestos-dgii.md`. Sin datos fiscales, VENTA funciona igual que siempre. |
| **AJUSTES** (antes CONFIGURACIÓN; `/configuracion` redirige a `/ajustes`) | Datos del negocio (nombre, teléfono, moneda, canales, pie de recibo), bancos, categorías de gastos e integración de pedidos web. Los productos se administran en **CATÁLOGO**; **INICIO** muestra los primeros pasos mientras el negocio está vacío. |

Nada se borra: ventas y gastos se **anulan** con un motivo, y los productos se **desactivan**.

## Diseño

Fintech claro: menú lateral azul marino (`#031B3A` a `#08264A`), lienzo azul hielo (`#EAF4FF`) y tarjetas blancas de
16 px con borde `#D4E3F3` y sombra suave; campos y botones de 12 px y controles de elegir en píldora. Azul `#0866E8`
para acciones e ingresos, cian `#16BCEB` para acentos, rojo `#E74450` para gastos y vencido, verde `#08B88A` para lo
cobrado y ámbar `#E6A23C` para stock bajo. Letra Segoe UI (Arial donde no exista); los montos llevan la clase
`tabular-nums` para que las cifras queden alineadas.

- Variables: `src/app/globals.css`. Los colores de marca (`--ordina-*`, `--surface`, `--text-*`…) se definen una vez;
  los componentes usan las clases `pos-*`, que salen de ellos.
- Componentes comunes: `src/components/ui.tsx` (`Card`, `Kpi`, `Badge`, `Button`, `Segmented`, `SearchInput`, `Modal`,
  `EmptyState`, `PageAction`…). Iconos: `lucide-react`.
- Menú: completo desde 1024 px, solo iconos desde 768 px y barra inferior en móvil (`src/components/nav.tsx`).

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
- Balance neto del día = ventas pagadas − gastos activos, igual que `db/queries/daily_report.sql`.

## Limitaciones conocidas

Sin invitaciones ni gestión de miembros (solo el dueño que se registra), sin límite de intentos de login, la zona horaria es
fija (`America/Santo_Domingo`) y la membresía solo se comprueba al iniciar sesión.
Se usa `scrypt` de `node:crypto` y un JWT HS256 propio en lugar de `bcrypt`/`argon2`/`jose`, para no añadir dependencias.

## API

Todas las rutas piden sesión (`requireBusinessSession`), salvo `/api/auth/*` y `/api/integrations/*` (estas usan la llave del negocio).

| Método y ruta | Uso |
|---|---|
| `POST /api/auth/register` · `POST /api/auth/login` · `POST /api/auth/logout` | Alta de negocio, entrada y salida (cookie `HttpOnly` firmada, 7 días). |
| `GET/PUT /api/business` · `GET/POST /api/business/integration` | Datos del negocio · llave de pedidos web (el secreto se muestra una sola vez). |
| `GET /api/shifts` · `POST /api/shifts` | Lista de turnos · abrir turno. |
| `GET /api/shifts/current` | Turno abierto con su cuadre en vivo. |
| `POST /api/shifts/:id/close` | Cerrar turno. |
| `GET /api/sales?shift_id=` · `POST /api/sales` | Ventas del turno · registrar venta. |
| `POST /api/sales/:id/void` | Anular venta (`void_reason`). |
| `GET /api/expenses?shift_id=` · `POST /api/expenses` | Gastos del turno · registrar gasto. |
| `POST /api/expenses/:id/void` | Anular gasto (`void_reason`). |
| `GET /api/catalog[?active=1]` · `POST /api/catalog` · `PATCH /api/catalog/:id` | Catálogo. |
| `GET/POST /api/categories/product` · `GET/POST /api/categories/expense` | Categorías (`?active=1` para solo activas). |
| `PATCH /api/categories/:tipo/:id` | Renombrar o activar / desactivar una categoría. |
| `GET /api/orders` · `POST /api/orders` | Pedidos recientes (activos primero) · crear pedido con sus líneas. |
| `POST /api/orders/:id/state` · `/method` · `/payment` | Cambiar estado, método de pago y cobrar el pedido. |
| `GET /api/inventory` · `POST /api/inventory` | Insumos y últimos movimientos · crear insumo. |
| `POST /api/inventory/:id/movements` | Entrada, salida o conteo físico. |
| `GET /api/reports?shift_id=&channel=` · `GET /api/reports?from=&to=&channel=` | Reporte de un turno o de un rango de fechas (cuadre, canal, categorías, productos, por hora o por día). |
| `GET /api/reports/csv` (mismos parámetros) | El mismo reporte en CSV. |
| `/api/fiscal/*` | Facturación fiscal: `profile`, `certificate`, `sequences`, `customers`, `receipts`, `purchases`, `received`, `exports/{606,607,608}`, `it1`, `z-report`, `contingency`, `sync` y `cron`. Cada ruta explica su cuerpo en el código. |

## Pendiente a propósito

Fallas del esquema que quedan para después: `daily_report.sql` toma el último turno y no el
elegido, la base de datos acepta ventas y gastos en un turno ya cerrado, y `shift_closings` no
comprueba que la diferencia cuadre con lo contado.
