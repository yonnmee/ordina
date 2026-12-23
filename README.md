# Ordina · Sandra Empanadas

Aplicación web interna para registrar ventas, gastos, turnos y el cierre diario en RD$.
Next.js (App Router) + TypeScript + Tailwind CSS v4 + MySQL 8 (`mysql2/promise`).

## Correr en local

1. **Base de datos (MySQL 8.0.20 o más nuevo).** Crea el esquema y el catálogo inicial:

   ```bash
   mysql -u root -p < db/migrations/001_initial_schema.sql
   mysql -u root -p < db/seeds/001_catalog_items.sql
   ```

   La app también crea sola, al arrancar, las tablas que falten y aplica
   `db/migrations/002_categories.sql` (categorías de productos y de gastos). Funciona en MySQL 8 y en TiDB.

   Usuario recomendado para la app (nunca borra datos):

   ```sql
   CREATE USER 'ordina'@'%' IDENTIFIED BY 'una-contraseña';
   GRANT SELECT, INSERT, UPDATE, CREATE, ALTER, INDEX, REFERENCES ON ordina.* TO 'ordina'@'%';
   ```

   Sin permisos `CREATE` y `ALTER`, corre tú `db/migrations/002_categories.sql` una vez.

   > Si MySQL usa `caching_sha2_password` (lo normal en MySQL 8) y te conectas **sin TLS**,
   > `mysql2` rechaza la conexión. En local crea el usuario con
   > `IDENTIFIED WITH mysql_native_password BY '...'`; en producción conéctate con TLS
   > (por ejemplo, `?ssl={"rejectUnauthorized":true}` al final de `DATABASE_URL`).
   >
   > Si el servidor de la base de datos no es local (por ejemplo, TiDB Cloud), la app usa TLS
   > automáticamente. `DATABASE_SSL=false` lo desactiva; `DATABASE_SSL=true` lo fuerza.

2. **Variables de entorno.** Copia `.env.example` a `.env.local` y completa:

   - `DATABASE_URL`: `mysql://usuario:contraseña@host:3306/ordina`
   - `ADMIN_PASSWORD`: contraseña para entrar al panel.
   - `ADMIN_SESSION_SECRET`: texto largo y aleatorio (mínimo 16 caracteres).

3. **Instala y arranca:**

   ```bash
   npm install
   npm run dev      # http://localhost:3000
   ```

   Otros comandos: `npm run build`, `npm start`, `npm run typecheck`, `npm test`.

## Cómo se usa

| Vista | Qué hace |
|---|---|
| Encabezado | Nombre de la sección y turno activo; al tocarlo lleva a Ajustes. |
| Navegación | En computadora, menú lateral con Soporte y Cerrar sesión. En móvil y tableta, barra inferior fija con Venta, Pedidos, Gastos, Inventario y Reporte; Ajustes se abre con el engranaje del encabezado, y ahí están la ayuda y Cerrar sesión. |
| **VENTA** | Productos activos por categoría, producto libre, canal (Mostrador / WhatsApp), pago en efectivo, transferencia o mixto, nota, **descuento** (hasta 5 % libre; de 6 % a 10 % con la contraseña del admin; máximo 10 %) y lista de ventas del turno con **Anular**. |
| **GASTOS** | Registrar gasto (descripción, categoría, Caja / Transferencia, monto) y lista del turno con **Anular**. Se puede crear una categoría nueva desde el formulario. |
| **PEDIDOS** | Pedidos de Mostrador y de la App: filtros por estado y origen, columnas de ancho ajustable, **+ Nuevo pedido** (cliente, teléfono, entrega, productos, abono, nota) y botones para avanzar Pendiente → Preparando → Listo → Entregado o **Cancelar**. Al entregar se registra **una** venta pagada en el turno abierto (efectivo, transferencia o mixto) y queda en `orders.sale_id`; con "Ya cobrado" no se crea otra venta. El abono es informativo. |
| **INVENTARIO** | Existencias, mínimo y aviso de stock bajo. Registrar **Entrada** (`purchase`), **Salida** (`waste`) o **Conteo físico** (`adjustment`, guarda la diferencia); cada uno escribe en `inventory_movements` y actualiza `inventory_items.stock_qty` en una transacción, sin dejar existencias negativas. **+ Nuevo insumo**. |
| **REPORTE** | Elegir un turno o un **rango de fechas** (Desde – Hasta, suma todos los turnos de esas fechas; máximo un año) y canal, KPIs, gráficas, CSV, imprimir y confirmar el cierre. |
| **AJUSTES** (antes CONFIGURACIÓN; `/configuracion` redirige a `/ajustes`) | Abrir turno y ver su cuadre en vivo; administrar productos, categorías de productos y categorías de gastos (crear, editar o renombrar, activar / desactivar). |

Nada se borra: ventas y gastos se **anulan** con un motivo, y los productos se **desactivan**.

## Diseño

Estilo de app financiera de iPhone: lienzo `#F7F8FA`, tarjetas blancas de 22 px, texto `#111827` y `#6B7280`,
bordes `#E5E7EB`. El color es solo para el dinero: verde `#17A34A` ingresos, rojo `#DB2625` gastos y amarillo
`#FEF3C7` lo que queda en caja o necesita atención. Sin degradados ni cristal. Las variables están en
`src/app/globals.css`, los componentes comunes en `src/components/ui.tsx` y los iconos son de `lucide-react`.
La letra es SF Pro en equipos Apple e Inter en los demás.

## Reglas importantes

- Montos en centavos enteros. Lo que se escribe en RD$ se convierte desde el texto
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
- Las tablas de pedidos e inventario vienen de `db/migrations/002_orders_inventory.sql`, que se aplica
  a mano (la app no las crea). Sus `id` usan `utf8mb4_bin`, por eso la app las une con `sales` y
  `catalog_items` con `IN (?)` en lugar de `JOIN`.
- Un pedido entregado y cobrado cuenta como venta del turno (REPORTE y cierre); el pedido en sí no suma
  dinero, así el ingreso no se cuenta dos veces.
- Balance neto del día = ventas pagadas − gastos activos, igual que `db/queries/daily_report.sql`.

## API

Todas las rutas, salvo las de `admin`, piden sesión (`requireAdmin`).

| Método y ruta | Uso |
|---|---|
| `POST /api/admin/login` · `POST /api/admin/logout` · `GET /api/admin/session` | Sesión (cookie `HttpOnly` firmada con HMAC-SHA256, 12 h). |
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
| `POST /api/orders/:id/status` | Avanzar, entregar (con cobro opcional) o cancelar (`from`, `to`, `payment`, `reason`). |
| `GET /api/inventory` · `POST /api/inventory` | Insumos y últimos movimientos · crear insumo. |
| `POST /api/inventory/:id/movements` | Entrada, salida o conteo físico. |
| `GET /api/reports?shift_id=&channel=` · `GET /api/reports?from=&to=&channel=` | Reporte de un turno o de un rango de fechas (cuadre, canal, categorías, productos, por hora o por día). |
| `GET /api/reports/csv` (mismos parámetros) | El mismo reporte en CSV. |

## Pendiente a propósito

Fallas del esquema que quedan para después: `daily_report.sql` toma el último turno y no el
elegido, la base de datos acepta ventas y gastos en un turno ya cerrado, y `shift_closings` no
comprueba que la diferencia cuadre con lo contado.
