import "server-only";
import type mysql from "mysql2/promise";
import type { RowDataPacket } from "mysql2/promise";

/**
 * Prepara la base de datos al arrancar (una vez por proceso). Todo es idempotente:
 * 1. Tablas de db/migrations/001_initial_schema.sql si faltan (base nueva, por ejemplo en TiDB).
 * 2. db/migrations/002_categories.sql: categorías de productos y de gastos.
 * Nunca borra datos.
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

async function migrate(pool: mysql.Pool): Promise<void> {
  for (const sql of TABLES_001) await pool.query(sql);

  await pool.query(CATEGORY_TABLE("product_categories"));
  await pool.query(CATEGORY_TABLE("expense_categories"));

  // Categorías de gastos de siempre.
  await pool.query(
    `INSERT IGNORE INTO expense_categories (id, name) VALUES
       ('insumos', 'Insumos'), ('gas', 'Gas'), ('empaques', 'Empaques'), ('delivery', 'Delivery'), ('otros', 'Otros')`,
  );

  // Las categorías de productos que ya usan los productos.
  await pool.query(
    `INSERT IGNORE INTO product_categories (id, name)
     SELECT DISTINCT category, CONCAT(UPPER(LEFT(category, 1)), SUBSTRING(category, 2))
       FROM catalog_items`,
  );

  // expenses.category deja de ser una lista fija para aceptar categorías nuevas.
  const [cols] = await pool.query<RowDataPacket[]>(
    `SELECT DATA_TYPE AS t FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'expenses' AND COLUMN_NAME = 'category'`,
  );
  if (cols[0] && String(cols[0].t).toLowerCase() === "enum") {
    await pool.query(`ALTER TABLE expenses MODIFY category VARCHAR(80) NOT NULL`);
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
