-- Ordina · esquema limpio MULTI-NEGOCIO (MySQL 8 / TiDB).
--
-- Para una base NUEVA. Crea todo con business_id NOT NULL y llave foránea a businesses(id).
-- Si ya tienes datos de antes, usa db/migrations/009_multitenant.sql (o deja que la app lo haga sola al arrancar).
--
-- Reglas:
--   * Todo lo operativo cuelga de un negocio: cada consulta de la app filtra por business_id, que sale SOLO de la cookie firmada.
--   * Los ids de productos, categorías y bancos son únicos en toda la base; la app les pone un sufijo del negocio
--     para que dos negocios puedan tener "Refrescos" sin chocar. Los nombres sí son únicos POR negocio.
--   * Un solo turno abierto POR NEGOCIO: UNIQUE (business_id, open_lock), con open_lock = 1 solo si el turno está abierto.
--   * Dinero en centavos (enteros). Fechas y horas en UTC.

CREATE DATABASE IF NOT EXISTS ordina CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE ordina;

-- ───────────── Cuentas ─────────────

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,            -- scrypt$N$r$p$sal$hash (ver src/lib/password.ts)
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS businesses (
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
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS business_members (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  user_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  role ENUM('OWNER', 'ADMIN', 'CASHIER') NOT NULL DEFAULT 'CASHIER',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_members_business_user (business_id, user_id),
  INDEX idx_members_user (user_id),
  CONSTRAINT fk_members_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_members_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;

-- Ajustes del negocio: admin_email, active_channels ('counter,whatsapp,app'), receipt_footer.
CREATE TABLE IF NOT EXISTS business_settings (
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  setting_key VARCHAR(60) NOT NULL,
  setting_value TEXT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (business_id, setting_key),
  CONSTRAINT fk_settings_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

-- Llave de pedidos web POR negocio. api_key identifica al negocio; del secreto solo se guarda su SHA-256.
CREATE TABLE IF NOT EXISTS business_integrations (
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
) ENGINE=InnoDB;

-- ───────────── Catálogo y categorías ─────────────

CREATE TABLE IF NOT EXISTS product_categories (
  id VARCHAR(80) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  name VARCHAR(80) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_product_categories_business_name (business_id, name),
  CONSTRAINT fk_product_categories_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS expense_categories (
  id VARCHAR(80) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  name VARCHAR(80) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_expense_categories_business_name (business_id, name),
  CONSTRAINT fk_expense_categories_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS catalog_items (
  id VARCHAR(100) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  name VARCHAR(150) NOT NULL,
  sku VARCHAR(60) NULL,
  category VARCHAR(80) NOT NULL,                 -- id de product_categories (la app la crea al escribir un nombre nuevo)
  price_cents INT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,       -- disponibilidad: activar / desactivar
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_catalog_business_active (business_id, is_active),
  UNIQUE KEY uq_catalog_business_sku (business_id, sku),
  CONSTRAINT fk_catalog_items_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT chk_catalog_price_non_negative CHECK (price_cents >= 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS bank_accounts (
  id VARCHAR(40) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  bank_name VARCHAR(80) NOT NULL,
  account_holder VARCHAR(120) NULL,
  account_number VARCHAR(40) NULL,
  account_type VARCHAR(20) NULL,
  holder_id VARCHAR(30) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_banks_business (business_id),
  CONSTRAINT fk_bank_accounts_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

-- ───────────── Turnos, ventas, gastos y cierres ─────────────

CREATE TABLE IF NOT EXISTS shifts (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY DEFAULT (UUID()),
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  business_date DATE NOT NULL,
  opened_by VARCHAR(100) NOT NULL,
  opened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  opening_cash_cents INT NOT NULL,
  status ENUM('open', 'closed') NOT NULL DEFAULT 'open',
  open_lock TINYINT GENERATED ALWAYS AS (IF(status = 'open', 1, NULL)) STORED,
  INDEX idx_shifts_business_status (business_id, status, opened_at),
  UNIQUE KEY one_open_shift_per_business (business_id, open_lock),
  CONSTRAINT fk_shifts_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT chk_shift_opening_cash_non_negative CHECK (opening_cash_cents >= 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sales (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY DEFAULT (UUID()),
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  shift_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  channel ENUM('counter', 'whatsapp', 'app') NOT NULL,
  cash_cents INT NOT NULL DEFAULT 0,
  transfer_cents INT NOT NULL DEFAULT 0,
  total_cents INT NOT NULL,
  status ENUM('paid', 'voided') NOT NULL DEFAULT 'paid',
  void_reason TEXT NULL,
  note TEXT NULL,
  transfer_bank VARCHAR(40) NULL,
  discount_percent TINYINT NOT NULL DEFAULT 0,
  discount_cents INT NOT NULL DEFAULT 0,
  discount_authorized BOOLEAN NOT NULL DEFAULT FALSE,
  customer_name VARCHAR(120) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sales_business_shift (business_id, shift_id, status),
  CONSTRAINT fk_sales_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_sales_shift FOREIGN KEY (shift_id) REFERENCES shifts(id),
  CONSTRAINT chk_sales_cash_non_negative CHECK (cash_cents >= 0),
  CONSTRAINT chk_sales_transfer_non_negative CHECK (transfer_cents >= 0),
  CONSTRAINT chk_sales_total_positive CHECK (total_cents > 0),
  CONSTRAINT chk_sales_sum_matches_total CHECK (cash_cents + transfer_cents = total_cents),
  CONSTRAINT chk_sales_void_reason CHECK (status <> 'voided' OR void_reason IS NOT NULL)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sale_items (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY DEFAULT (UUID()),
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  sale_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  catalog_item_id VARCHAR(100) COLLATE utf8mb4_bin NULL,
  item_name VARCHAR(150) NOT NULL,
  unit_price_cents INT NOT NULL,
  quantity INT NOT NULL,
  line_total_cents INT NOT NULL,
  INDEX idx_sale_items_business (business_id, sale_id),
  CONSTRAINT fk_sale_items_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_sale_items_sale FOREIGN KEY (sale_id) REFERENCES sales(id),
  CONSTRAINT fk_sale_items_catalog FOREIGN KEY (catalog_item_id) REFERENCES catalog_items(id),
  CONSTRAINT chk_sale_items_price_non_negative CHECK (unit_price_cents >= 0),
  CONSTRAINT chk_sale_items_qty_positive CHECK (quantity > 0),
  CONSTRAINT chk_sale_items_line_total CHECK (line_total_cents = unit_price_cents * quantity)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS expenses (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY DEFAULT (UUID()),
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  shift_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  category VARCHAR(80) NOT NULL,                 -- id de expense_categories
  payment_source ENUM('cash_drawer', 'transfer') NOT NULL,
  amount_cents INT NOT NULL,
  description VARCHAR(255) NOT NULL,
  status ENUM('active', 'voided') NOT NULL DEFAULT 'active',
  void_reason TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_expenses_business_shift (business_id, shift_id, status),
  CONSTRAINT fk_expenses_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_expenses_shift FOREIGN KEY (shift_id) REFERENCES shifts(id),
  CONSTRAINT chk_expenses_amount_positive CHECK (amount_cents > 0),
  CONSTRAINT chk_expenses_void_reason CHECK (status <> 'voided' OR void_reason IS NOT NULL)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS shift_closings (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY DEFAULT (UUID()),
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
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
  INDEX idx_closings_business (business_id, shift_id),
  CONSTRAINT fk_shift_closings_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_shift_closings_shift FOREIGN KEY (shift_id) REFERENCES shifts(id),
  CONSTRAINT chk_closing_sales_cash CHECK (sales_cash_cents >= 0),
  CONSTRAINT chk_closing_sales_transfer CHECK (sales_transfer_cents >= 0),
  CONSTRAINT chk_closing_expenses_cash CHECK (expenses_cash_cents >= 0),
  CONSTRAINT chk_closing_expenses_transfer CHECK (expenses_transfer_cents >= 0),
  CONSTRAINT chk_closing_counted_cash CHECK (counted_cash_cents >= 0)
) ENGINE=InnoDB;

-- ───────────── Pedidos ─────────────

-- Contador de números de orden POR negocio: name = 'o:' + business_id.
CREATE TABLE IF NOT EXISTS order_counters (
  name VARCHAR(40) NOT NULL PRIMARY KEY,
  value INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS orders (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  channel ENUM('counter', 'whatsapp', 'app') NOT NULL DEFAULT 'counter',
  customer_name VARCHAR(120) NOT NULL,
  customer_phone VARCHAR(30) NULL,
  scheduled_for DATETIME NULL,
  status ENUM('pending', 'preparing', 'ready', 'delivered', 'cancelled') NOT NULL DEFAULT 'pending',
  total_cents INT NOT NULL,
  deposit_cents INT NOT NULL DEFAULT 0,
  sale_id CHAR(36) COLLATE utf8mb4_bin NULL,
  notes TEXT NULL,
  taken_by VARCHAR(100) NULL,
  external_order_id VARCHAR(64) NULL,            -- id que manda el sitio web del negocio (evita duplicados)
  fulfillment VARCHAR(20) NULL,
  delivery_address VARCHAR(300) NULL,
  payment_method VARCHAR(20) NULL,
  cash_tendered_cents INT NULL,
  order_number INT NULL,
  delivered_at DATETIME NULL,
  paid_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_orders_business_status (business_id, status, created_at),
  UNIQUE KEY uq_orders_business_number (business_id, order_number),
  UNIQUE KEY uq_orders_business_external (business_id, external_order_id),
  CONSTRAINT fk_orders_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_orders_sale FOREIGN KEY (sale_id) REFERENCES sales(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS order_items (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  order_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  catalog_item_id VARCHAR(100) COLLATE utf8mb4_bin NULL,
  item_name VARCHAR(120) NOT NULL,
  qty INT NOT NULL,
  unit_price_cents INT NOT NULL,
  INDEX idx_order_items_business (business_id, order_id),
  CONSTRAINT fk_order_items_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_order_items_catalog FOREIGN KEY (catalog_item_id) REFERENCES catalog_items(id)
) ENGINE=InnoDB;

-- ───────────── Inventario ─────────────

CREATE TABLE IF NOT EXISTS inventory_items (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  name VARCHAR(120) NOT NULL,
  unit VARCHAR(20) NOT NULL,
  stock_qty DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  min_stock_qty DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_inventory_business (business_id, status),
  CONSTRAINT fk_inventory_items_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS inventory_movements (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  inventory_item_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  shift_id CHAR(36) COLLATE utf8mb4_bin NULL,
  movement_type ENUM('purchase', 'sale', 'waste', 'adjustment') NOT NULL,
  qty_delta DECIMAL(10,2) NOT NULL,
  unit_cost_cents INT NULL,
  expense_id CHAR(36) COLLATE utf8mb4_bin NULL,
  sale_id CHAR(36) COLLATE utf8mb4_bin NULL,
  notes VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_inv_mov_business (business_id, created_at),
  CONSTRAINT fk_inventory_movements_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_inv_mov_item FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id),
  CONSTRAINT fk_inv_mov_shift FOREIGN KEY (shift_id) REFERENCES shifts(id),
  CONSTRAINT fk_inv_mov_expense FOREIGN KEY (expense_id) REFERENCES expenses(id),
  CONSTRAINT fk_inv_mov_sale FOREIGN KEY (sale_id) REFERENCES sales(id)
) ENGINE=InnoDB;
