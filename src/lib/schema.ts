import "server-only";
import type mysql from "mysql2/promise";
import type { RowDataPacket } from "mysql2/promise";
import { logServerError } from "./http";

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
 * Las tablas que ya existen no se vuelven a declarar. Nunca borra tablas ni datos.
 */

const TABLES_001 = [
  `CREATE TABLE IF NOT EXISTS catalog_items (
    id VARCHAR(100) NOT NULL PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    category VARCHAR(80) NOT NULL,
    price_cents INT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_catalog_price_non_negative CHECK (price_cents >= 0)
  ) ENGINE=InnoDB`,
  `CREATE TABLE IF NOT EXISTS shifts (
    id CHAR(36) NOT NULL PRIMARY KEY DEFAULT (UUID()),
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
    id CHAR(36) NOT NULL PRIMARY KEY DEFAULT (UUID()),
    shift_id CHAR(36) NOT NULL,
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
    id CHAR(36) NOT NULL PRIMARY KEY DEFAULT (UUID()),
    sale_id CHAR(36) NOT NULL,
    catalog_item_id VARCHAR(100) NULL,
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
    id CHAR(36) NOT NULL PRIMARY KEY DEFAULT (UUID()),
    shift_id CHAR(36) NOT NULL,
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
    id CHAR(36) NOT NULL PRIMARY KEY DEFAULT (UUID()),
    shift_id CHAR(36) NOT NULL,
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
    id VARCHAR(80) NOT NULL PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_${table}_name (name)
  ) ENGINE=InnoDB`;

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
  const creates = [...TABLES_001, CATEGORY_TABLE("product_categories"), CATEGORY_TABLE("expense_categories")];
  for (const sql of creates) {
    const name = tableName(sql);
    if (!tables.has(name)) await required(`crear ${name}`, () => pool.query(sql));
  }

  // Categorías de gastos de siempre.
  await optional("categorías de gastos", () =>
    pool.query(
      `INSERT IGNORE INTO expense_categories (id, name) VALUES
         ('insumos', 'Insumos'), ('gas', 'Gas'), ('empaques', 'Empaques'), ('delivery', 'Delivery'), ('otros', 'Otros')`,
    ),
  );

  // Las categorías de productos que ya usan los productos.
  await optional("categorías de productos", () =>
    pool.query(
      `INSERT IGNORE INTO product_categories (id, name)
       SELECT DISTINCT category, CONCAT(UPPER(LEFT(category, 1)), SUBSTRING(category, 2))
         FROM catalog_items`,
    ),
  );

  // expenses.category deja de ser una lista fija para aceptar categorías nuevas.
  await optional("expenses.category a texto", () => expenseCategoryToText(pool));

  // 003: bancos para transferencias y "Tomado por" en pedidos (solo agrega).
  if (!tables.has("bank_accounts")) await optional("crear bank_accounts", () => pool.query(BANK_TABLE));
  await optional("bancos de siempre", () =>
    pool.query(`INSERT IGNORE INTO bank_accounts (id, bank_name) VALUES ('banreservas', 'Banreservas'), ('popular', 'Popular')`),
  );
  await optional("sales.transfer_bank", () => addColumn(pool, "sales", "transfer_bank", "VARCHAR(40) NULL"));
  if (tables.has("orders")) await optional("orders.taken_by", () => addColumn(pool, "orders", "taken_by", "VARCHAR(100) NULL"));

  // 004: ajustes generales (solo agrega una tabla).
  if (!tables.has("app_settings")) await optional("crear app_settings", () => pool.query(SETTINGS_TABLE));

  // 005: canal "App" (pedidos de la app web de Sandra Empanadas). Solo agrega.
  if (tables.has("orders")) {
    await optional("orders.channel con 'app'", () => addEnumValue(pool, "orders", "channel", "ENUM('counter', 'whatsapp', 'app') NOT NULL DEFAULT 'whatsapp'"));
    await optional("orders.external_order_id", () => addColumn(pool, "orders", "external_order_id", "VARCHAR(64) NULL"));
    await optional("índice único external_order_id", () => addUniqueIndex(pool, "orders", "uq_orders_external_order_id", "external_order_id"));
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
  if (!tables.has("order_counters")) await optional("crear order_counters", () => pool.query(COUNTERS_TABLE));
  if (tables.has("orders")) {
    await optional("orders.order_number", () => addColumn(pool, "orders", "order_number", "INT NULL"));
    await optional("índice único order_number", () => addUniqueIndex(pool, "orders", "uq_orders_order_number", "order_number"));
    await optional("orders.delivered_at", () => addColumn(pool, "orders", "delivered_at", "DATETIME NULL"));
    // El contador arranca después del número más alto que ya exista (solo la primera vez).
    await optional("contador de órdenes", () =>
      pool.query(`INSERT IGNORE INTO order_counters (name, value) SELECT 'orders', COALESCE(MAX(order_number), 0) FROM orders`),
    );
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

  await optional("revisar columnas nuevas", async () => {
    features = await detectFeatures(pool);
  });
}

const COUNTERS_TABLE = `CREATE TABLE IF NOT EXISTS order_counters (
    name VARCHAR(40) NOT NULL PRIMARY KEY,
    value INT NOT NULL DEFAULT 0
  ) ENGINE=InnoDB`;

const SETTINGS_TABLE = `CREATE TABLE IF NOT EXISTS app_settings (
    setting_key VARCHAR(60) NOT NULL PRIMARY KEY,
    setting_value TEXT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`;

const BANK_TABLE = `CREATE TABLE IF NOT EXISTS bank_accounts (
    id VARCHAR(40) NOT NULL PRIMARY KEY,
    bank_name VARCHAR(80) NOT NULL,
    account_holder VARCHAR(120) NULL,
    account_number VARCHAR(40) NULL,
    account_type VARCHAR(20) NULL,
    holder_id VARCHAR(30) NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`;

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

async function addUniqueIndex(pool: mysql.Pool, table: string, name: string, column: string): Promise<void> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ? LIMIT 1`,
    [table, name],
  );
  if (rows.length > 0) return;
  await pool.query(`ALTER TABLE ${table} ADD UNIQUE INDEX ${name} (${column})`);
}

/** Qué partes de las migraciones 003 a 008 están disponibles (si fallaron, la app sigue sin ellas). */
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
  return {
    bankAccounts: tables.has("bank_accounts"),
    salesTransferBank: salesCols.has("transfer_bank"),
    ordersTakenBy: orderCols.has("taken_by"),
    ordersApp,
    salesApp: await enumHasApp(pool, "sales", "channel"),
    appSettings: tables.has("app_settings"),
    salesDiscount: DISCOUNT_COLUMNS.every((c) => salesCols.has(c)),
    ordersNumber,
    ordersDeliveredAt: orderCols.has("delivered_at"),
    ordersPaidAt: orderCols.has("paid_at"),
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
