import "server-only";
import type mysql from "mysql2/promise";
import type { RowDataPacket } from "mysql2/promise";
import { AUDIT_LOG_TABLE } from "./audit-ddl";
import { AUTH_DEVICES_TABLE } from "./devices-ddl";
import { EMAIL_CODES_TABLE } from "./email-codes-ddl";
import { FISCAL_COLUMNS, FISCAL_LINKS, FISCAL_TABLE_NAMES, FISCAL_TABLES } from "./fiscal/ddl";
import { logServerError } from "./http";
import { AUTH_ATTEMPTS_TABLE, SCAN_USAGE_TABLE } from "./limits-ddl";
import { DOCUMENT_SCANS_TABLE } from "./scans";

/**
 * Prepara la base de datos al arrancar (una vez por proceso). Todo es idempotente:
 * 1. Tablas de db/migrations/001_initial_schema.sql si faltan (base nueva, por ejemplo en TiDB).
 * 2. db/migrations/002_categories.sql: categorías de productos y de gastos.
 * 3. db/migrations/003_bancos_tomado_por.sql: bancos y "Tomado por" (si falla, la app sigue sin eso).
 * 4. db/migrations/004_ajustes_alertas.sql: ajustes (correo del admin para alertas de cierre).
 * 5. db/migrations/005_app_orders.sql: canal "App" y datos de pedidos de la app web (si falla, la app sigue sin eso).
 * 6. db/migrations/006_descuentos.sql: descuento de cada venta (si falla, la app sigue sin descuentos).
 * 7. db/migrations/007_numero_orden_entregado.sql: número de orden y hora real de entrega (si falla, la app sigue sin eso).
 * 8. db/migrations/008_pago_pedidos.sql: pago de pedidos separado de la entrega (si falla, la app sigue sin eso).
 * 9. db/migrations/009_multitenant.sql: usuarios, negocios y business_id en todas las tablas (ver addTenantColumns y finishTenancy).
 * 10. db/migrations/010_cliente_ventas.sql: nombre del cliente en cada venta (si falla, la app sigue sin guardarlo).
 * 11. db/migrations/012_facturacion_fiscal.sql: comprobantes fiscales NCF y e-CF (si falla, la app sigue sin facturación fiscal).
 * 12. db/migrations/013_document_scans.sql: sesiones para subir facturas desde el teléfono (si falla, la app sigue; la subida desde la computadora funciona igual).
 * 13. db/migrations/014_codigos_correo.sql: correo confirmado, versión de sesión y códigos de 6 dígitos (obligatorio: el acceso depende de esto).
 * 14. db/migrations/015_google.sql: cuenta de Google conectada a cada usuario (obligatorio, igual que 014).
 * 15. db/migrations/016_abonos.sql: abonos de pedidos como dinero recibido (obligatorio: el cuadre de caja los suma).
 * 16. db/migrations/017_recetas_costos.sql: recetas, costo de los productos y descuento de insumos (si falla, la app sigue sin eso).
 * 17. db/migrations/018_limites.sql: contraseñas falladas (obligatorio: el acceso depende de esto) y lecturas de documentos por día.
 * Las tablas que ya existen no se vuelven a declarar. Nunca borra tablas ni datos.
 */

/*
 * Todo id (llave primaria o foránea) lleva COLLATE utf8mb4_bin escrito, igual que en db/schema.sql.
 * TiDB usa utf8mb4_bin si no se indica nada, pero MySQL 8 usa utf8mb4_0900_ai_ci, y ahí una llave foránea entre
 * columnas con distinta collation falla con ER_FK_INCOMPATIBLE_COLUMNS.
 */
const TABLES_001 = [
  `CREATE TABLE IF NOT EXISTS catalog_items (
    id VARCHAR(100) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    category VARCHAR(80) NOT NULL,
    price_cents INT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_catalog_price_non_negative CHECK (price_cents >= 0)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS shifts (
    id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY DEFAULT (UUID()),
    business_date DATE NOT NULL,
    opened_by VARCHAR(100) NOT NULL,
    opened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    opening_cash_cents INT NOT NULL,
    status ENUM('open', 'closed') NOT NULL DEFAULT 'open',
    open_lock TINYINT GENERATED ALWAYS AS (IF(status = 'open', 1, NULL)) STORED,
    UNIQUE KEY one_open_shift_at_a_time (open_lock),
    CONSTRAINT chk_shift_opening_cash_non_negative CHECK (opening_cash_cents >= 0)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS sales (
    id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY DEFAULT (UUID()),
    shift_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    channel ENUM('counter', 'whatsapp') NOT NULL,
    cash_cents INT NOT NULL DEFAULT 0,
    transfer_cents INT NOT NULL DEFAULT 0,
    total_cents INT NOT NULL,
    status ENUM('paid', 'voided') NOT NULL DEFAULT 'paid',
    void_reason TEXT NULL,
    note TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_sales_shift_status (shift_id, status),
    CONSTRAINT fk_sales_shift FOREIGN KEY (shift_id) REFERENCES shifts(id),
    CONSTRAINT chk_sales_cash_non_negative CHECK (cash_cents >= 0),
    CONSTRAINT chk_sales_transfer_non_negative CHECK (transfer_cents >= 0),
    CONSTRAINT chk_sales_total_positive CHECK (total_cents > 0),
    CONSTRAINT chk_sales_sum_matches_total CHECK (cash_cents + transfer_cents = total_cents),
    CONSTRAINT chk_sales_void_reason CHECK (status <> 'voided' OR void_reason IS NOT NULL)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS sale_items (
    id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY DEFAULT (UUID()),
    sale_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    catalog_item_id VARCHAR(100) COLLATE utf8mb4_bin NULL,
    item_name VARCHAR(150) NOT NULL,
    unit_price_cents INT NOT NULL,
    quantity INT NOT NULL,
    line_total_cents INT NOT NULL,
    INDEX idx_sale_items_sale (sale_id),
    CONSTRAINT fk_sale_items_sale FOREIGN KEY (sale_id) REFERENCES sales(id),
    CONSTRAINT fk_sale_items_catalog FOREIGN KEY (catalog_item_id) REFERENCES catalog_items(id),
    CONSTRAINT chk_sale_items_price_non_negative CHECK (unit_price_cents >= 0),
    CONSTRAINT chk_sale_items_qty_positive CHECK (quantity > 0),
    CONSTRAINT chk_sale_items_line_total CHECK (line_total_cents = unit_price_cents * quantity)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS expenses (
    id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY DEFAULT (UUID()),
    shift_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    category VARCHAR(80) NOT NULL,
    payment_source ENUM('cash_drawer', 'transfer') NOT NULL,
    amount_cents INT NOT NULL,
    description VARCHAR(255) NOT NULL,
    status ENUM('active', 'voided') NOT NULL DEFAULT 'active',
    void_reason TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_expenses_shift_status (shift_id, status),
    CONSTRAINT fk_expenses_shift FOREIGN KEY (shift_id) REFERENCES shifts(id),
    CONSTRAINT chk_expenses_amount_positive CHECK (amount_cents > 0),
    CONSTRAINT chk_expenses_void_reason CHECK (status <> 'voided' OR void_reason IS NOT NULL)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS shift_closings (
    id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY DEFAULT (UUID()),
    shift_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    closed_by VARCHAR(100) NOT NULL,
    closed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sales_cash_cents INT NOT NULL,
    sales_transfer_cents INT NOT NULL,
    expenses_cash_cents INT NOT NULL,
    expenses_transfer_cents INT NOT NULL,
    expected_cash_cents INT NOT NULL,
    counted_cash_cents INT NOT NULL,
    difference_cents INT NOT NULL,
    closing_note TEXT NULL,
    UNIQUE KEY uq_shift_closings_shift (shift_id),
    CONSTRAINT fk_shift_closings_shift FOREIGN KEY (shift_id) REFERENCES shifts(id),
    CONSTRAINT chk_closing_sales_cash CHECK (sales_cash_cents >= 0),
    CONSTRAINT chk_closing_sales_transfer CHECK (sales_transfer_cents >= 0),
    CONSTRAINT chk_closing_expenses_cash CHECK (expenses_cash_cents >= 0),
    CONSTRAINT chk_closing_expenses_transfer CHECK (expenses_transfer_cents >= 0),
    CONSTRAINT chk_closing_counted_cash CHECK (counted_cash_cents >= 0)
  ) ENGINE=InnoDB`,
];

const CATEGORY_TABLE = (table: string) => `CREATE TABLE IF NOT EXISTS ${table} (
    id VARCHAR(80) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_${table}_name (name)
  ) ENGINE=InnoDB`;


/** Negocios y usuarios (multi-tenant). Los ids son UUID con collation binaria, igual que business_id en cada tabla. */
const TENANCY_TABLES = [
  `CREATE TABLE IF NOT EXISTS users (
    id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(254) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    email_verified_at DATETIME NULL,
    session_version INT NOT NULL DEFAULT 0,
    google_sub VARCHAR(255) COLLATE utf8mb4_bin NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_users_email (email),
    UNIQUE KEY uq_users_google_sub (google_sub)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS businesses (
    id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
    owner_user_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    name VARCHAR(120) NOT NULL,
    slug VARCHAR(60) NOT NULL,
    currency_symbol VARCHAR(8) NOT NULL DEFAULT 'RD$',
    phone VARCHAR(30) NULL,
    address VARCHAR(255) NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_businesses_slug (slug),
    INDEX idx_businesses_owner (owner_user_id),
    CONSTRAINT fk_businesses_owner FOREIGN KEY (owner_user_id) REFERENCES users(id)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS business_members (
    id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
    business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    user_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    role ENUM('OWNER', 'ADMIN', 'CASHIER') NOT NULL DEFAULT 'CASHIER',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_members_business_user (business_id, user_id),
    INDEX idx_members_user (user_id),
    CONSTRAINT fk_members_business FOREIGN KEY (business_id) REFERENCES businesses(id),
    CONSTRAINT fk_members_user FOREIGN KEY (user_id) REFERENCES users(id)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS business_settings (
    business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    setting_key VARCHAR(60) NOT NULL,
    setting_value TEXT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (business_id, setting_key),
    CONSTRAINT fk_settings_business FOREIGN KEY (business_id) REFERENCES businesses(id)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS business_integrations (
    id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
    business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    kind VARCHAR(30) NOT NULL DEFAULT 'web_orders',
    api_key VARCHAR(60) NOT NULL,
    webhook_secret_hash CHAR(64) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    rotated_at TIMESTAMP NULL,
    UNIQUE KEY uq_integrations_api_key (api_key),
    UNIQUE KEY uq_integrations_business_kind (business_id, kind),
    CONSTRAINT fk_integrations_business FOREIGN KEY (business_id) REFERENCES businesses(id)
  ) ENGINE=InnoDB`,
];

/** Pedidos e inventario (db/migrations/002_orders_inventory.sql) para bases nuevas. */
const ORDER_INVENTORY_TABLES = [
  `CREATE TABLE IF NOT EXISTS orders (
    id CHAR(36) COLLATE utf8mb4_bin PRIMARY KEY,
    channel ENUM('counter', 'whatsapp') NOT NULL DEFAULT 'whatsapp',
    customer_name VARCHAR(120) NOT NULL,
    customer_phone VARCHAR(30) NULL,
    scheduled_for DATETIME NULL,
    status ENUM('pending', 'preparing', 'ready', 'delivered', 'cancelled') NOT NULL DEFAULT 'pending',
    total_cents INT NOT NULL,
    deposit_cents INT NOT NULL DEFAULT 0,
    sale_id CHAR(36) COLLATE utf8mb4_bin NULL,
    notes TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_orders_sale FOREIGN KEY (sale_id) REFERENCES sales(id)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id CHAR(36) COLLATE utf8mb4_bin PRIMARY KEY,
    order_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    catalog_item_id VARCHAR(100) COLLATE utf8mb4_bin NULL,
    item_name VARCHAR(120) NOT NULL,
    qty INT NOT NULL,
    unit_price_cents INT NOT NULL,
    CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    CONSTRAINT fk_order_items_catalog FOREIGN KEY (catalog_item_id) REFERENCES catalog_items(id)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS inventory_items (
    id CHAR(36) COLLATE utf8mb4_bin PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    unit VARCHAR(20) NOT NULL,
    stock_qty DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    min_stock_qty DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS inventory_movements (
    id CHAR(36) COLLATE utf8mb4_bin PRIMARY KEY,
    inventory_item_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    shift_id CHAR(36) COLLATE utf8mb4_bin NULL,
    movement_type ENUM('purchase', 'sale', 'waste', 'adjustment') NOT NULL,
    qty_delta DECIMAL(10,2) NOT NULL,
    unit_cost_cents INT NULL,
    expense_id CHAR(36) COLLATE utf8mb4_bin NULL,
    sale_id CHAR(36) COLLATE utf8mb4_bin NULL,
    notes VARCHAR(255) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_inv_mov_item FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id)
  ) ENGINE=InnoDB`,
];

/** Abonos de pedidos (016). Sin llaves foráneas aquí: se agregan aparte, si las collations de la base lo permiten. */
const DEPOSITS_TABLE = `CREATE TABLE IF NOT EXISTS order_deposits (
    id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
    business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    order_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    shift_id CHAR(36) COLLATE utf8mb4_bin NULL,
    kind ENUM('deposit', 'refund') NOT NULL DEFAULT 'deposit',
    method VARCHAR(20) NULL,
    amount_cents INT NOT NULL,
    transfer_bank VARCHAR(40) NULL,
    status ENUM('active', 'refunded', 'voided') NOT NULL DEFAULT 'active',
    void_reason TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_deposits_business_shift (business_id, shift_id),
    INDEX idx_deposits_business_order (business_id, order_id),
    CONSTRAINT chk_deposits_amount_positive CHECK (amount_cents > 0),
    CONSTRAINT chk_deposits_void_reason CHECK (status <> 'voided' OR void_reason IS NOT NULL)
  ) ENGINE=InnoDB`;

/** [nombre, columna, tabla]: llaves foráneas de order_deposits. */
const DEPOSIT_LINKS = [
  ["fk_deposits_business", "business_id", "businesses(id)"],
  ["fk_deposits_order", "order_id", "orders(id)"],
  ["fk_deposits_shift", "shift_id", "shifts(id)"],
] as const;

type Step = () => Promise<unknown>;

const tableName = (sql: string) => /CREATE TABLE IF NOT EXISTS (\w+)/.exec(sql)![1];

/** Paso obligatorio: si falla, se anota el detalle en los logs y se corta. */
async function required(name: string, run: Step): Promise<void> {
  try {
    await run();
  } catch (error) {
    logServerError(`schema: ${name}`, error);
    throw error;
  }
}

/** Paso opcional: si falla, se anota en los logs y la app sigue funcionando. */
async function optional(name: string, run: Step): Promise<void> {
  try {
    await run();
  } catch (error) {
    logServerError(`schema (opcional): ${name}`, error);
  }
}

async function existingTables(pool: mysql.Pool): Promise<Set<string>> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()`,
  );
  return new Set(rows.map((r) => String(r.name).toLowerCase()));
}

async function migrate(pool: mysql.Pool): Promise<void> {
  // Primero una consulta simple: si la conexión (usuario, TLS, base) falla, el log lo dice claro.
  let tables = new Set<string>();
  await required("conexión y lista de tablas", async () => {
    tables = await existingTables(pool);
  });

  // Solo se crea lo que falta. Las tablas que ya existen (por ejemplo, creadas a mano en TiDB)
  // no se tocan, así no importa si sus tipos o collations son un poco distintos.
  const creates = [
    ...TENANCY_TABLES,
    ...TABLES_001,
    CATEGORY_TABLE("product_categories"),
    CATEGORY_TABLE("expense_categories"),
    ...ORDER_INVENTORY_TABLES,
    BANK_TABLE,
    COUNTERS_TABLE,
  ];
  for (const sql of creates) {
    const name = tableName(sql);
    if (!tables.has(name)) await required(`crear ${name}`, () => pool.query(sql));
  }
  tables = await existingTables(pool);

  // 014: acceso. Correo confirmado, versión de sesión y códigos por correo (solo agrega).
  await required("users.email_verified_at", () => addColumn(pool, "users", "email_verified_at", "DATETIME NULL"));
  await required("users.session_version", () => addColumn(pool, "users", "session_version", "INT NOT NULL DEFAULT 0"));
  if (!tables.has("email_codes")) await required("crear email_codes", () => pool.query(EMAIL_CODES_TABLE));
  // 018: límite de contraseñas falladas.
  if (!tables.has("auth_attempts")) await required("crear auth_attempts", () => pool.query(AUTH_ATTEMPTS_TABLE));
  // 019: dispositivos de cada cuenta.
  if (!tables.has("auth_devices")) await required("crear auth_devices", () => pool.query(AUTH_DEVICES_TABLE));
  // 020: historial de quién hizo qué.
  if (!tables.has("audit_log")) await required("crear audit_log", () => pool.query(AUDIT_LOG_TABLE));
  // 015: Google.
  await required("users.google_sub", () => addColumn(pool, "users", "google_sub", "VARCHAR(255) COLLATE utf8mb4_bin NULL"));
  await required("índice uq_users_google_sub", async () => {
    const [index] = await pool.query<RowDataPacket[]>(
      `SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'uq_users_google_sub' LIMIT 1`,
    );
    if (index.length === 0) await pool.query(`ALTER TABLE users ADD UNIQUE INDEX uq_users_google_sub (google_sub)`);
  });

  // Multi-negocio: business_id (todavía aceptando NULL) en cada tabla. Los índices y el NOT NULL van al final.
  await required("business_id en las tablas", () => addTenantColumns(pool, tables));

  // expenses.category deja de ser una lista fija para aceptar categorías nuevas.
  await optional("expenses.category a texto", () => expenseCategoryToText(pool));

  // 003: bancos para transferencias y "Tomado por" en pedidos (solo agrega).
  await optional("sales.transfer_bank", () => addColumn(pool, "sales", "transfer_bank", "VARCHAR(40) NULL"));
  if (tables.has("orders")) await optional("orders.taken_by", () => addColumn(pool, "orders", "taken_by", "VARCHAR(100) NULL"));

  // 005: canal "App" (pedidos de la app web de cada negocio). Solo agrega.
  if (tables.has("orders")) {
    await optional("orders.channel con 'app'", () => addEnumValue(pool, "orders", "channel", "ENUM('counter', 'whatsapp', 'app') NOT NULL DEFAULT 'whatsapp'"));
    await optional("orders.external_order_id", () => addColumn(pool, "orders", "external_order_id", "VARCHAR(64) NULL"));
    await optional("orders.fulfillment", () => addColumn(pool, "orders", "fulfillment", "VARCHAR(20) NULL"));
    await optional("orders.delivery_address", () => addColumn(pool, "orders", "delivery_address", "VARCHAR(300) NULL"));
    await optional("orders.payment_method", () => addColumn(pool, "orders", "payment_method", "VARCHAR(20) NULL"));
    await optional("orders.cash_tendered_cents", () => addColumn(pool, "orders", "cash_tendered_cents", "INT NULL"));
  }
  await optional("sales.channel con 'app'", () => addEnumValue(pool, "sales", "channel", "ENUM('counter', 'whatsapp', 'app') NOT NULL"));

  // 006: descuentos en el cobro (solo agrega columnas con valor 0 / FALSE para las ventas viejas).
  await optional("sales.discount_percent", () => addColumn(pool, "sales", "discount_percent", "TINYINT NOT NULL DEFAULT 0"));
  await optional("sales.discount_cents", () => addColumn(pool, "sales", "discount_cents", "INT NOT NULL DEFAULT 0"));
  await optional("sales.discount_authorized", () => addColumn(pool, "sales", "discount_authorized", "BOOLEAN NOT NULL DEFAULT FALSE"));

  // 007: número de orden corto y hora real de entrega (solo agrega).
  if (tables.has("orders")) {
    await optional("orders.order_number", () => addColumn(pool, "orders", "order_number", "INT NULL"));
    await optional("orders.delivered_at", () => addColumn(pool, "orders", "delivered_at", "DATETIME NULL"));
  }

  // 008: pago separado de la entrega. Al crear la columna, los entregados con "Ya cobrado" quedan pagados.
  if (tables.has("orders")) {
    await optional("orders.paid_at", async () => {
      if ((await columnsOf(pool, "orders")).has("paid_at")) return;
      await pool.query(`ALTER TABLE orders ADD COLUMN paid_at DATETIME NULL`);
      await pool.query(
        `UPDATE orders SET paid_at = COALESCE(${(await columnsOf(pool, "orders")).has("delivered_at") ? "delivered_at, " : ""}created_at)
          WHERE status = 'delivered' AND sale_id IS NULL AND paid_at IS NULL`,
      );
    });
  }

  // 010: nombre del cliente en las ventas (obligatorio en Mostrador; lo valida la app). Solo agrega.
  await optional("sales.customer_name", () => addColumn(pool, "sales", "customer_name", "VARCHAR(120) NULL"));

  await required("índices por negocio y datos anteriores", () => finishTenancy(pool));

  await deposits(pool, tables);

  await fiscalTables(pool, tables);

  // 013: subir facturas desde el teléfono con un QR.
  if (!tables.has("document_scans")) await optional("crear document_scans", () => pool.query(DOCUMENT_SCANS_TABLE));
  // 018: tope diario de lecturas. Sin esta tabla no se lee ningún documento.
  if (!tables.has("scan_usage")) await optional("crear scan_usage", () => pool.query(SCAN_USAGE_TABLE));

  await recipeTables(pool, tables);

  await optional("revisar columnas nuevas", async () => {
    features = await detectFeatures(pool);
  });
}

const RECIPE_TABLE = `CREATE TABLE IF NOT EXISTS recipe_items (
    id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
    business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    catalog_item_id VARCHAR(100) COLLATE utf8mb4_bin NOT NULL,
    inventory_item_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    qty DECIMAL(10,2) NOT NULL,
    UNIQUE KEY uq_recipe_items_line (business_id, catalog_item_id, inventory_item_id),
    CONSTRAINT fk_recipe_items_business FOREIGN KEY (business_id) REFERENCES businesses(id)
  ) ENGINE=InnoDB`;

/** 017: recetas, costos y consumo de insumos. Solo agrega; los datos que se llenan salen de lo que ya está guardado. */
async function recipeTables(pool: mysql.Pool, tables: Set<string>): Promise<void> {
  if (!tables.has("recipe_items")) await optional("crear recipe_items", () => pool.query(RECIPE_TABLE));
  await optional("catalog_items.cost_cents", () => addColumn(pool, "catalog_items", "cost_cents", "INT NULL"));
  await optional("catalog_items.recipe_yield", () => addColumn(pool, "catalog_items", "recipe_yield", "INT NOT NULL DEFAULT 1"));
  await optional("sale_items.unit_cost_cents", () => addColumn(pool, "sale_items", "unit_cost_cents", "INT NULL"));
  await optional("inventory_items.pending_usage", () => addColumn(pool, "inventory_items", "pending_usage", "INT NOT NULL DEFAULT 0"));
  // Al crear la columna, cada insumo toma el costo de su última entrada que lo tenga.
  await optional("inventory_items.unit_cost_cents", async () => {
    if ((await columnsOf(pool, "inventory_items")).has("unit_cost_cents")) return;
    await addColumn(pool, "inventory_items", "unit_cost_cents", "INT NULL");
    await pool.query(
      `UPDATE inventory_items i SET i.updated_at = i.updated_at, i.unit_cost_cents = (
         SELECT m.unit_cost_cents FROM inventory_movements m
          WHERE m.inventory_item_id = i.id AND m.movement_type = 'purchase' AND m.unit_cost_cents > 0
          ORDER BY m.created_at DESC, m.id LIMIT 1)`,
    );
  });
  // Las compras de insumos ya van en el costo de lo vendido: se marcan para no restarlas dos veces de la ganancia.
  await optional("expense_categories.is_supply", async () => {
    if ((await columnsOf(pool, "expense_categories")).has("is_supply")) return;
    await addColumn(pool, "expense_categories", "is_supply", "BOOLEAN NOT NULL DEFAULT FALSE");
    await pool.query(
      `UPDATE expense_categories SET is_supply = TRUE
        WHERE LOWER(name) IN ('insumos', 'compra de insumos', 'ingredientes', 'materia prima', 'mercancía', 'mercancia')`,
    );
  });
  await optional("índice idx_inv_mov_sale", async () => {
    const [index] = await pool.query<RowDataPacket[]>(
      `SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'inventory_movements' AND INDEX_NAME = 'idx_inv_mov_sale' LIMIT 1`,
    );
    if (index.length === 0) await pool.query(`ALTER TABLE inventory_movements ADD INDEX idx_inv_mov_sale (business_id, sale_id)`);
  });
}

/**
 * 016: abonos de pedidos como dinero recibido. Solo agrega. Los abonos que ya estaban anotados en orders.deposit_cents
 * pasan a order_deposits sin turno ni método: no suman en ninguna caja, pero se restan al cobrar el pedido.
 */
async function deposits(pool: mysql.Pool, tables: Set<string>): Promise<void> {
  if (!tables.has("order_deposits")) await required("crear order_deposits", () => pool.query(DEPOSITS_TABLE));
  for (const [table, column] of [
    ["sales", "prepaid_cash_cents"],
    ["sales", "prepaid_transfer_cents"],
    ["shift_closings", "deposits_cash_cents"],
    ["shift_closings", "deposits_transfer_cents"],
  ]) {
    await required(`${table}.${column}`, () => addColumn(pool, table, column, "INT NOT NULL DEFAULT 0"));
  }
  // El id del abono viejo es el del pedido: repetir este paso no lo duplica.
  await required("abonos ya anotados", () =>
    pool.query(
      `INSERT IGNORE INTO order_deposits (id, business_id, order_id, kind, amount_cents, created_at)
       SELECT o.id, o.business_id, o.id, 'deposit', o.deposit_cents, o.created_at
         FROM orders o
        WHERE o.deposit_cents > 0 AND o.business_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM order_deposits d WHERE d.order_id = o.id)`,
    ),
  );
  const [fks] = await pool.query<RowDataPacket[]>(
    `SELECT CONSTRAINT_NAME AS c FROM information_schema.TABLE_CONSTRAINTS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'order_deposits' AND CONSTRAINT_TYPE = 'FOREIGN KEY'`,
  );
  const have = new Set(fks.map((r) => String(r.c).toLowerCase()));
  for (const [name, column, target] of DEPOSIT_LINKS) {
    if (have.has(name)) continue;
    await optional(name, () => pool.query(`ALTER TABLE order_deposits ADD CONSTRAINT ${name} FOREIGN KEY (${column}) REFERENCES ${target}`));
  }
}

/** 012: tablas de facturación fiscal, sus columnas en ventas y catálogo, y las llaves foráneas que la base acepte. */
async function fiscalTables(pool: mysql.Pool, tables: Set<string>): Promise<void> {
  for (const sql of FISCAL_TABLES) {
    const name = tableName(sql);
    if (!tables.has(name)) await optional(`crear ${name}`, () => pool.query(sql));
  }
  for (const [table, column, definition] of FISCAL_COLUMNS) {
    await optional(`${table}.${column}`, () => addColumn(pool, table, column, definition));
  }
  let have = new Set<string>();
  await optional("llaves foráneas fiscales", async () => {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT CONSTRAINT_NAME AS c FROM information_schema.TABLE_CONSTRAINTS
        WHERE TABLE_SCHEMA = DATABASE() AND CONSTRAINT_TYPE = 'FOREIGN KEY'`,
    );
    have = new Set(rows.map((r) => String(r.c).toLowerCase()));
  });
  for (const [table, name, column, target] of FISCAL_LINKS) {
    if (have.has(name)) continue;
    await optional(name, () => pool.query(`ALTER TABLE ${table} ADD CONSTRAINT ${name} FOREIGN KEY (${column}) REFERENCES ${target}`));
  }
}

const COUNTERS_TABLE = `CREATE TABLE IF NOT EXISTS order_counters (
    name VARCHAR(40) NOT NULL PRIMARY KEY,
    value INT NOT NULL DEFAULT 0
  ) ENGINE=InnoDB`;

const BANK_TABLE = `CREATE TABLE IF NOT EXISTS bank_accounts (
    id VARCHAR(40) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
    bank_name VARCHAR(80) NOT NULL,
    account_holder VARCHAR(120) NULL,
    account_number VARCHAR(40) NULL,
    account_type VARCHAR(20) NULL,
    holder_id VARCHAR(30) NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`;


/** Tablas que llevan business_id, con las tablas "padre" primero. */
const TENANT_TABLES = [
  "catalog_items",
  "shifts",
  "sales",
  "sale_items",
  "expenses",
  "shift_closings",
  "product_categories",
  "expense_categories",
  "bank_accounts",
  "orders",
  "order_items",
  "inventory_items",
  "inventory_movements",
] as const;

/** Índices por negocio: [nombre, columnas, único?]. Los únicos de antes (globales) se reemplazan por estos. */
const TENANT_INDEXES: Record<string, [string, string, boolean][]> = {
  catalog_items: [
    ["idx_catalog_business_active", "business_id, is_active", false],
    ["uq_catalog_business_sku", "business_id, sku", true],
  ],
  shifts: [
    ["idx_shifts_business_status", "business_id, status, opened_at", false],
    // Un solo turno abierto POR NEGOCIO (open_lock vale 1 mientras el turno está abierto y NULL cuando se cierra).
    ["one_open_shift_per_business", "business_id, open_lock", true],
  ],
  sales: [["idx_sales_business_shift", "business_id, shift_id, status", false]],
  sale_items: [["idx_sale_items_business", "business_id, sale_id", false]],
  expenses: [["idx_expenses_business_shift", "business_id, shift_id, status", false]],
  shift_closings: [["idx_closings_business", "business_id, shift_id", false]],
  product_categories: [["uq_product_categories_business_name", "business_id, name", true]],
  expense_categories: [["uq_expense_categories_business_name", "business_id, name", true]],
  bank_accounts: [["idx_banks_business", "business_id", false]],
  orders: [
    ["idx_orders_business_status", "business_id, status, created_at", false],
    ["uq_orders_business_number", "business_id, order_number", true],
    ["uq_orders_business_external", "business_id, external_order_id", true],
  ],
  order_items: [["idx_order_items_business", "business_id, order_id", false]],
  inventory_items: [["idx_inventory_business", "business_id, status", false]],
  inventory_movements: [["idx_inv_mov_business", "business_id, created_at", false]],
};

/** Índices únicos globales de antes: se borran cuando ya existe su reemplazo por negocio. */
const OLD_GLOBAL_INDEXES: [table: string, old: string, replacement: string][] = [
  ["shifts", "one_open_shift_at_a_time", "one_open_shift_per_business"],
  ["orders", "uq_orders_external_order_id", "uq_orders_business_external"],
  ["orders", "uq_orders_order_number", "uq_orders_business_number"],
  ["product_categories", "uq_product_categories_name", "uq_product_categories_business_name"],
  ["expense_categories", "uq_expense_categories_name", "uq_expense_categories_business_name"],
];

/** Paso 1 de la migración 009: business_id (aceptando NULL todavía) y sku en cada tabla que exista. */
async function addTenantColumns(pool: mysql.Pool, tables: Set<string>): Promise<void> {
  for (const table of TENANT_TABLES) {
    if (tables.has(table)) await addColumn(pool, table, "business_id", "CHAR(36) COLLATE utf8mb4_bin NULL");
  }
  await addColumn(pool, "catalog_items", "sku", "VARCHAR(60) NULL");
}

/**
 * Paso 2 de la migración 009 (después de las columnas de 005 a 008):
 * índices por negocio, datos viejos al negocio indicado en LEGACY_BUSINESS_SLUG, business_id NOT NULL y llaves foráneas.
 * Todo es idempotente y nunca borra datos.
 */
async function finishTenancy(pool: mysql.Pool): Promise<void> {
  const tables = await existingTables(pool);
  const indexes = async () => {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT TABLE_NAME AS t, INDEX_NAME AS i FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE()`,
    );
    return new Set(rows.map((r) => `${String(r.t).toLowerCase()}.${String(r.i).toLowerCase()}`));
  };

  let have = await indexes();
  for (const table of TENANT_TABLES) {
    if (!tables.has(table)) continue;
    for (const [name, columns, unique] of TENANT_INDEXES[table] ?? []) {
      if (have.has(`${table}.${name}`)) continue;
      await optional(`índice ${name}`, () => pool.query(`ALTER TABLE ${table} ADD ${unique ? "UNIQUE " : ""}INDEX ${name} (${columns})`));
    }
  }
  have = await indexes();
  for (const [table, old, replacement] of OLD_GLOBAL_INDEXES) {
    if (have.has(`${table}.${old}`) && have.has(`${table}.${replacement}`)) {
      await optional(`quitar índice global ${old}`, () => pool.query(`ALTER TABLE ${table} DROP INDEX ${old}`));
    }
  }

  await optional("datos anteriores al negocio de LEGACY_BUSINESS_SLUG", () => adoptLegacyData(pool, tables));

  // business_id obligatorio y con llave foránea, solo cuando ya no queda ninguna fila sin negocio.
  const [nullable] = await pool.query<RowDataPacket[]>(
    `SELECT TABLE_NAME AS t, IS_NULLABLE AS n FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'business_id'`,
  );
  const isNullable = new Map(nullable.map((r) => [String(r.t).toLowerCase(), r.n === "YES"]));
  const [fks] = await pool.query<RowDataPacket[]>(
    `SELECT TABLE_NAME AS t, CONSTRAINT_NAME AS c FROM information_schema.TABLE_CONSTRAINTS
      WHERE TABLE_SCHEMA = DATABASE() AND CONSTRAINT_TYPE = 'FOREIGN KEY'`,
  );
  const haveFk = new Set(fks.map((r) => `${String(r.t).toLowerCase()}.${String(r.c).toLowerCase()}`));
  for (const table of TENANT_TABLES) {
    if (!tables.has(table) || !isNullable.has(table)) continue;
    if (isNullable.get(table)) {
      const [orphans] = await pool.query<RowDataPacket[]>(`SELECT COUNT(*) AS n FROM ${table} WHERE business_id IS NULL`);
      if (Number(orphans[0]?.n ?? 0) > 0) {
        console.warn(`[ordina] ${table} tiene filas sin negocio. Define LEGACY_BUSINESS_SLUG con el negocio dueño de esos datos.`);
        continue;
      }
      await optional(`${table}.business_id NOT NULL`, () =>
        pool.query(`ALTER TABLE ${table} MODIFY COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL`),
      );
    }
    if (!haveFk.has(`${table}.fk_${table}_business`)) {
      await optional(`llave foránea ${table}.business_id`, () =>
        pool.query(`ALTER TABLE ${table} ADD CONSTRAINT fk_${table}_business FOREIGN KEY (business_id) REFERENCES businesses(id)`),
      );
    }
  }
}

/**
 * Una sola vez: los datos que existían antes de ser multi-negocio (business_id NULL) pasan al negocio cuyo slug
 * está en LEGACY_BUSINESS_SLUG. Hay que fijarlo a propósito: si no, nadie hereda datos por accidente.
 */
async function adoptLegacyData(pool: mysql.Pool, tables: Set<string>): Promise<void> {
  const slug = process.env.LEGACY_BUSINESS_SLUG?.trim();
  if (!slug) return;
  const [found] = await pool.query<RowDataPacket[]>(`SELECT id FROM businesses WHERE slug = ? LIMIT 1`, [slug]);
  const businessId = found[0]?.id as string | undefined;
  if (!businessId) return;
  for (const table of TENANT_TABLES) {
    if (tables.has(table)) await pool.query(`UPDATE ${table} SET business_id = ? WHERE business_id IS NULL`, [businessId]);
  }
  if (tables.has("app_settings")) {
    await pool.query(
      `INSERT IGNORE INTO business_settings (business_id, setting_key, setting_value)
       SELECT ?, setting_key, setting_value FROM app_settings`,
      [businessId],
    );
  }
}

async function columnsOf(pool: mysql.Pool, table: string): Promise<Set<string>> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [table],
  );
  return new Set(rows.map((r) => String(r.name).toLowerCase()));
}

/** Agrega una columna si falta. Nunca cambia ni borra las que ya existen. */
async function addColumn(pool: mysql.Pool, table: string, column: string, definition: string): Promise<void> {
  if ((await columnsOf(pool, table)).has(column)) return;
  await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

/** Agrega 'app' al final de un ENUM de canal, solo si falta (los valores que ya existen no cambian). */
async function addEnumValue(pool: mysql.Pool, table: string, column: string, definition: string): Promise<void> {
  if (await enumHasApp(pool, table, column)) return;
  await pool.query(`ALTER TABLE ${table} MODIFY COLUMN ${column} ${definition}`);
}

async function enumHasApp(pool: mysql.Pool, table: string, column: string): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COLUMN_TYPE AS ct FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  );
  return rows.length > 0 && /'app'/.test(String(rows[0].ct));
}

/** Qué partes de las migraciones 003 a 010 están disponibles (si fallaron, la app sigue sin ellas). */
export type SchemaFeatures = {
  bankAccounts: boolean;
  salesTransferBank: boolean;
  ordersTakenBy: boolean;
  /** orders acepta el canal 'app' y tiene external_order_id único y los datos de entrega y pago. */
  ordersApp: boolean;
  /** sales acepta el canal 'app' (si no, la venta de un pedido de la app se anota como WhatsApp). */
  salesApp: boolean;
  appSettings: boolean;
  /** sales tiene discount_percent, discount_cents y discount_authorized. */
  salesDiscount: boolean;
  /** orders.order_number (único) y la tabla order_counters. */
  ordersNumber: boolean;
  /** orders.delivered_at: hora real de entrega. */
  ordersDeliveredAt: boolean;
  /** orders.paid_at: pago separado de la entrega. */
  ordersPaidAt: boolean;
  /** sales.customer_name: cliente de la venta (010). */
  salesCustomer: boolean;
  /** Todas las tablas y columnas de la facturación fiscal (012). */
  fiscal: boolean;
  /** Recetas, costo de los productos y descuento de insumos al vender (017). */
  recipes: boolean;
};
let features: SchemaFeatures = {
  bankAccounts: false,
  salesTransferBank: false,
  ordersTakenBy: false,
  ordersApp: false,
  salesApp: false,
  appSettings: false,
  salesDiscount: false,
  ordersNumber: false,
  ordersDeliveredAt: false,
  ordersPaidAt: false,
  salesCustomer: false,
  fiscal: false,
  recipes: false,
};

const DISCOUNT_COLUMNS = ["discount_percent", "discount_cents", "discount_authorized"];

const APP_ORDER_COLUMNS = ["external_order_id", "fulfillment", "delivery_address", "payment_method", "cash_tendered_cents"];

async function detectFeatures(pool: mysql.Pool): Promise<SchemaFeatures> {
  const tables = await existingTables(pool);
  const orderCols = tables.has("orders") ? await columnsOf(pool, "orders") : new Set<string>();
  let ordersApp = false;
  if (tables.has("orders") && APP_ORDER_COLUMNS.every((c) => orderCols.has(c)) && (await enumHasApp(pool, "orders", "channel"))) {
    const [idx] = await pool.query<RowDataPacket[]>(
      `SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'external_order_id' AND NON_UNIQUE = 0 LIMIT 1`,
    );
    ordersApp = idx.length > 0;
  }
  const salesCols = await columnsOf(pool, "sales");
  let ordersNumber = false;
  if (tables.has("order_counters") && orderCols.has("order_number")) {
    const [idx] = await pool.query<RowDataPacket[]>(
      `SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'order_number' AND NON_UNIQUE = 0 LIMIT 1`,
    );
    ordersNumber = idx.length > 0;
  }
  const columnSets: Record<string, Set<string>> = {
    catalog_items: await columnsOf(pool, "catalog_items"),
    sale_items: await columnsOf(pool, "sale_items"),
    sales: salesCols,
  };
  const inventoryCols = await columnsOf(pool, "inventory_items");
  const recipes =
    tables.has("recipe_items") &&
    ["cost_cents", "recipe_yield"].every((c) => columnSets.catalog_items.has(c)) &&
    columnSets.sale_items.has("unit_cost_cents") &&
    ["pending_usage", "unit_cost_cents"].every((c) => inventoryCols.has(c)) &&
    (await columnsOf(pool, "expense_categories")).has("is_supply");
  return {
    bankAccounts: tables.has("bank_accounts"),
    salesTransferBank: salesCols.has("transfer_bank"),
    ordersTakenBy: orderCols.has("taken_by"),
    ordersApp,
    salesApp: await enumHasApp(pool, "sales", "channel"),
    appSettings: tables.has("business_settings"),
    salesDiscount: DISCOUNT_COLUMNS.every((c) => salesCols.has(c)),
    ordersNumber,
    ordersDeliveredAt: orderCols.has("delivered_at"),
    ordersPaidAt: orderCols.has("paid_at"),
    salesCustomer: salesCols.has("customer_name"),
    fiscal: FISCAL_TABLE_NAMES.every((t) => tables.has(t)) && FISCAL_COLUMNS.every(([t, c]) => columnSets[t].has(c)),
    recipes,
  };
}

export function schemaFeatures(): SchemaFeatures {
  return features;
}

async function expenseColumns(pool: mysql.Pool): Promise<Map<string, { type: string; columnType: string }>> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COLUMN_NAME AS name, DATA_TYPE AS t, COLUMN_TYPE AS ct FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'expenses'`,
  );
  return new Map(rows.map((r) => [String(r.name).toLowerCase(), { type: String(r.t).toLowerCase(), columnType: String(r.ct) }]));
}

/**
 * Pasa expenses.category de ENUM a VARCHAR(80) sin perder datos.
 * MySQL lo hace con un MODIFY. TiDB no permite cambiar un ENUM a otro tipo (errno 8200), así que ahí:
 * 1. se agrega category_text y se copian los valores,
 * 2. la columna vieja se renombra a category_enum_old (queda con sus datos, solo pasa a aceptar NULL),
 * 3. category_text pasa a llamarse category.
 * Cada paso revisa el estado actual, así que si algo se corta a la mitad, continúa en la próxima vez.
 */
async function expenseCategoryToText(pool: mysql.Pool): Promise<void> {
  let cols = await expenseColumns(pool);
  const current = cols.get("category");
  if (current && current.type !== "enum") return; // ya está lista

  if (current) {
    try {
      await pool.query(`ALTER TABLE expenses MODIFY category VARCHAR(80) NOT NULL`);
      return;
    } catch (error) {
      const e = error as { errno?: number; message?: string };
      if (e?.errno !== 8200 && !/unsupported modify column/i.test(e?.message ?? "")) throw error;
      console.warn("[ordina] TiDB no permite MODIFY de ENUM a VARCHAR; se usa columna nueva y se conserva la vieja.");
    }

    if (!cols.has("category_text")) {
      await pool.query(`ALTER TABLE expenses ADD COLUMN category_text VARCHAR(80) NULL`);
    }
    await pool.query(`UPDATE expenses SET category_text = CAST(category AS CHAR) WHERE category_text IS NULL`);
    const [check] = await pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM expenses WHERE category_text IS NULL OR category_text <> CAST(category AS CHAR)`,
    );
    if (Number(check[0]?.n ?? 0) !== 0) throw new Error("La copia de expenses.category no coincide; no se cambió nada más.");
    await pool.query(`ALTER TABLE expenses CHANGE COLUMN category category_enum_old ${current.columnType} NULL`);
    cols = await expenseColumns(pool);
  }

  if (!cols.has("category") && cols.has("category_text")) {
    if (cols.has("category_enum_old")) {
      // Gastos que entraron justo durante el cambio.
      await pool.query(
        `UPDATE expenses SET category_text = CAST(category_enum_old AS CHAR) WHERE category_text IS NULL`,
      );
    }
    await pool.query(`ALTER TABLE expenses CHANGE COLUMN category_text category VARCHAR(80) NOT NULL`);
  }
}

let ready: Promise<void> | null = null;

export function ensureSchema(pool: mysql.Pool): Promise<void> {
  if (!ready) {
    ready = migrate(pool).catch((error) => {
      ready = null; // se reintenta en la próxima solicitud
      throw error;
    });
  }
  return ready;
}
