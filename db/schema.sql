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
  password_hash VARCHAR(255) NOT NULL,            -- scrypt$N$r$p$sal$hash, o 'sin-contraseña' (ver src/lib/password.ts)
  email_verified_at DATETIME NULL,                -- cuándo se confirmó el correo con un código
  session_version INT NOT NULL DEFAULT 0,         -- sube al cambiar la contraseña o con «Cerrar todas las sesiones»
  google_sub VARCHAR(255) COLLATE utf8mb4_bin NULL, -- cuenta de Google conectada (identificador fijo, no el correo)
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_google_sub (google_sub)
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
  is_supply BOOLEAN NOT NULL DEFAULT FALSE,      -- compra de insumos: no se resta de la ganancia (ya va en el costo)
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
  cost_cents INT NULL,                           -- costo escrito a mano; NULL = el de la receta
  recipe_yield INT NOT NULL DEFAULT 1,           -- unidades que salen de la receta (recipe_items)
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
  prepaid_cash_cents INT NOT NULL DEFAULT 0,     -- parte de cash_cents que ya había entrado como abono del pedido
  prepaid_transfer_cents INT NOT NULL DEFAULT 0, -- lo mismo, de transfer_cents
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
  unit_cost_cents INT NULL,                      -- lo que costaba el producto al venderlo; NULL = no se conocía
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
  deposits_cash_cents INT NOT NULL DEFAULT 0,     -- abonos recibidos menos devueltos en el turno
  deposits_transfer_cents INT NOT NULL DEFAULT 0,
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

-- Abonos de pedidos: dinero que entró (o se devolvió) en un turno. shift_id y method NULL = abono anotado antes de la 016.
CREATE TABLE IF NOT EXISTS order_deposits (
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
  CONSTRAINT fk_deposits_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_deposits_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_deposits_shift FOREIGN KEY (shift_id) REFERENCES shifts(id),
  CONSTRAINT chk_deposits_amount_positive CHECK (amount_cents > 0),
  CONSTRAINT chk_deposits_void_reason CHECK (status <> 'voided' OR void_reason IS NOT NULL)
) ENGINE=InnoDB;

-- ───────────── Inventario ─────────────

CREATE TABLE IF NOT EXISTS inventory_items (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  name VARCHAR(120) NOT NULL,
  unit VARCHAR(20) NOT NULL,
  stock_qty DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  min_stock_qty DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  pending_usage INT NOT NULL DEFAULT 0,          -- fracción vendida que aún no llega a 0.01 (en 0.00001 de la unidad)
  unit_cost_cents INT NULL,                      -- último costo por unidad
  status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_inventory_business (business_id, status),
  CONSTRAINT fk_inventory_items_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

-- Receta: insumos de cada producto. qty alcanza para catalog_items.recipe_yield unidades.
CREATE TABLE IF NOT EXISTS recipe_items (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  catalog_item_id VARCHAR(100) COLLATE utf8mb4_bin NOT NULL,
  inventory_item_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  qty DECIMAL(10,2) NOT NULL,
  UNIQUE KEY uq_recipe_items_line (business_id, catalog_item_id, inventory_item_id),
  CONSTRAINT fk_recipe_items_business FOREIGN KEY (business_id) REFERENCES businesses(id)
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
  INDEX idx_inv_mov_sale (business_id, sale_id),
  CONSTRAINT fk_inventory_movements_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_inv_mov_item FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id),
  CONSTRAINT fk_inv_mov_shift FOREIGN KEY (shift_id) REFERENCES shifts(id),
  CONSTRAINT fk_inv_mov_expense FOREIGN KEY (expense_id) REFERENCES expenses(id),
  CONSTRAINT fk_inv_mov_sale FOREIGN KEY (sale_id) REFERENCES sales(id)
) ENGINE=InnoDB;

-- Sesiones para subir facturas desde el teléfono (QR). Solo se guarda el hash del token.
CREATE TABLE IF NOT EXISTS document_scans (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  created_by CHAR(36) COLLATE utf8mb4_bin NULL,
  target VARCHAR(20) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'waiting',
  attempts INT NOT NULL DEFAULT 0,
  file_name VARCHAR(200) NULL,
  result_json MEDIUMTEXT NULL,
  error VARCHAR(255) NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_document_scans_token (token_hash),
  INDEX idx_document_scans_business (business_id, created_at),
  CONSTRAINT fk_document_scans_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

-- Códigos de 6 dígitos por correo (registro y recuperación). Del código solo se guarda un HMAC (src/lib/email-codes.ts).
CREATE TABLE IF NOT EXISTS email_codes (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  purpose VARCHAR(20) NOT NULL,
  email VARCHAR(254) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  payload_json TEXT NULL,
  attempts INT NOT NULL DEFAULT 0,
  ip_hash CHAR(64) NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_email_codes_email (email, created_at),
  INDEX idx_email_codes_ip (ip_hash, created_at),
  INDEX idx_email_codes_created (created_at)
) ENGINE=InnoDB;

-- Contraseñas falladas al entrar (kind 'login') o al autorizar un descuento (kind 'discount').
-- subject_hash: HMAC del correo o del negocio. source_hash: HMAC de la IP o del usuario. Se limpia sola al día.
CREATE TABLE IF NOT EXISTS auth_attempts (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  kind VARCHAR(20) NOT NULL,
  subject_hash CHAR(64) NOT NULL,
  source_hash CHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_auth_attempts_subject (kind, subject_hash, created_at),
  INDEX idx_auth_attempts_source (kind, source_hash, created_at),
  INDEX idx_auth_attempts_created (created_at)
) ENGINE=InnoDB;

-- Un dispositivo es un navegador donde ya se entró con un código del correo. secret_hash: HMAC del secreto que guarda su
-- cookie (nunca el secreto). Al cerrarlo desde Ajustes se llena revoked_at y esa sesión deja de servir en la siguiente solicitud.
CREATE TABLE IF NOT EXISTS auth_devices (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  user_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  secret_hash CHAR(64) NOT NULL,
  label VARCHAR(60) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at DATETIME NULL,
  INDEX idx_auth_devices_user (user_id, revoked_at)
) ENGINE=InnoDB;

-- Solo se agrega, nunca se edita ni se borra. Guarda el nombre y el rol de quien actuó en ese momento.
-- No guarda contraseñas, códigos, claves ni direcciones IP.
CREATE TABLE IF NOT EXISTS audit_log (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  user_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  actor_name VARCHAR(120) NOT NULL,
  actor_role VARCHAR(10) NOT NULL,
  action VARCHAR(40) NOT NULL,
  entity VARCHAR(30) NULL,
  entity_id VARCHAR(80) NULL,
  detail VARCHAR(300) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_log_business (business_id, created_at)
) ENGINE=InnoDB;

-- Documentos leídos por día. scope: id del negocio, o "*" para el total de Ordina.
CREATE TABLE IF NOT EXISTS scan_usage (
  scope VARCHAR(36) COLLATE utf8mb4_bin NOT NULL,
  usage_date DATE NOT NULL,
  used INT NOT NULL DEFAULT 0,
  PRIMARY KEY (scope, usage_date)
) ENGINE=InnoDB;

-- ───────────── Facturación fiscal (generado: npm run fiscal:sql) ─────────────

CREATE TABLE IF NOT EXISTS fiscal_profiles (
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  fiscal_mode ENUM('TRADITIONAL', 'ELECTRONIC') NOT NULL DEFAULT 'TRADITIONAL',
  auto_issue BOOLEAN NOT NULL DEFAULT FALSE,
  rnc VARCHAR(11) NOT NULL,
  legal_name VARCHAR(150) NOT NULL,
  trade_name VARCHAR(150) NULL,
  fiscal_address VARCHAR(100) NOT NULL,
  municipality_code CHAR(6) NULL,
  province_code CHAR(6) NULL,
  phone VARCHAR(12) NULL,
  email VARCHAR(80) NULL,
  economic_activity VARCHAR(100) NULL,
  dgii_environment ENUM('TesteCF', 'CerteCF', 'Prod') NOT NULL DEFAULT 'TesteCF',
  contingency_policy ENUM('SERIE_B', 'OFFLINE_ECF') NOT NULL DEFAULT 'SERIE_B',
  contingency_source ENUM('CONNECTION', 'CERTIFICATE', 'MANUAL') NULL,
  contingency_since DATETIME NULL,
  contingency_reason VARCHAR(255) NULL,
  last_probe_at DATETIME NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_fiscal_profiles_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS fiscal_certificates (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  subject VARCHAR(255) NOT NULL,
  serial_number VARCHAR(80) NOT NULL,
  valid_from DATETIME NOT NULL,
  valid_to DATETIME NOT NULL,
  encrypted_bundle TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_fiscal_certificates_business (business_id, is_active, valid_to),
  CONSTRAINT fk_fiscal_certificates_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ncf_sequences (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  series ENUM('B', 'E') NOT NULL,
  doc_type CHAR(2) NOT NULL,
  dgii_environment VARCHAR(8) NOT NULL DEFAULT '',
  range_from BIGINT NOT NULL,
  range_to BIGINT NOT NULL,
  next_number BIGINT NOT NULL,
  expires_on DATE NULL,
  alert_threshold INT NOT NULL DEFAULT 50,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ncf_sequences_range (business_id, series, doc_type, dgii_environment, range_from),
  INDEX idx_ncf_sequences_take (business_id, series, doc_type, dgii_environment, is_active, range_from),
  CONSTRAINT fk_ncf_sequences_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT chk_ncf_sequences_range CHECK (range_from >= 1 AND range_to >= range_from),
  CONSTRAINT chk_ncf_sequences_next CHECK (next_number >= range_from AND next_number <= range_to + 1)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS fiscal_customers (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  tax_id VARCHAR(11) NOT NULL,
  name VARCHAR(150) NOT NULL,
  customer_type ENUM('CONTRIBUYENTE', 'CONSUMIDOR', 'REGIMEN_ESPECIAL', 'GUBERNAMENTAL') NOT NULL DEFAULT 'CONTRIBUYENTE',
  itbis_exempt BOOLEAN NOT NULL DEFAULT FALSE,
  verified_manually BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_fiscal_customers_tax_id (business_id, tax_id),
  CONSTRAINT fk_fiscal_customers_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS fiscal_receipts (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  kind ENUM('CREDITO_FISCAL', 'CONSUMO', 'NOTA_DEBITO', 'NOTA_CREDITO', 'COMPRAS', 'GASTOS_MENORES', 'REGIMENES_ESPECIALES', 'GUBERNAMENTAL') NOT NULL,
  series ENUM('B', 'E') NOT NULL,
  doc_type CHAR(2) NOT NULL,
  ncf VARCHAR(13) NOT NULL,
  dgii_environment VARCHAR(8) NOT NULL DEFAULT '',
  sequence_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  sequence_expires_on DATE NULL,
  issued_on DATE NOT NULL,
  issued_at DATETIME NOT NULL,
  shift_id CHAR(36) COLLATE utf8mb4_bin NULL,
  sale_id CHAR(36) COLLATE utf8mb4_bin NULL,
  expense_id CHAR(36) COLLATE utf8mb4_bin NULL,
  created_by CHAR(36) COLLATE utf8mb4_bin NULL,
  party_tax_id VARCHAR(11) NULL,
  party_id_type TINYINT NULL,
  party_name VARCHAR(150) NULL,
  modified_receipt_id CHAR(36) COLLATE utf8mb4_bin NULL,
  modified_ncf VARCHAR(19) NULL,
  modified_issued_on DATE NULL,
  modification_code TINYINT NULL,
  modification_reason VARCHAR(90) NULL,
  itbis_refundable BOOLEAN NOT NULL DEFAULT TRUE,
  income_type CHAR(2) NOT NULL DEFAULT '01',
  payment_term TINYINT NOT NULL DEFAULT 1,
  due_on DATE NULL,
  prices_include_itbis BOOLEAN NOT NULL DEFAULT TRUE,
  discount_cents BIGINT NOT NULL DEFAULT 0,
  taxed18_cents BIGINT NOT NULL DEFAULT 0,
  taxed16_cents BIGINT NOT NULL DEFAULT 0,
  taxed0_cents BIGINT NOT NULL DEFAULT 0,
  exempt_cents BIGINT NOT NULL DEFAULT 0,
  itbis18_cents BIGINT NOT NULL DEFAULT 0,
  itbis16_cents BIGINT NOT NULL DEFAULT 0,
  selective_tax_cents BIGINT NOT NULL DEFAULT 0,
  other_taxes_cents BIGINT NOT NULL DEFAULT 0,
  tip_cents BIGINT NOT NULL DEFAULT 0,
  total_cents BIGINT NOT NULL,
  itbis_withheld_cents BIGINT NOT NULL DEFAULT 0,
  isr_withheld_cents BIGINT NOT NULL DEFAULT 0,
  withheld_on DATE NULL,
  cash_cents BIGINT NOT NULL DEFAULT 0,
  transfer_cents BIGINT NOT NULL DEFAULT 0,
  card_cents BIGINT NOT NULL DEFAULT 0,
  credit_cents BIGINT NOT NULL DEFAULT 0,
  gift_cents BIGINT NOT NULL DEFAULT 0,
  barter_cents BIGINT NOT NULL DEFAULT 0,
  other_forms_cents BIGINT NOT NULL DEFAULT 0,
  status ENUM('ISSUED', 'VOIDED') NOT NULL DEFAULT 'ISSUED',
  void_code CHAR(2) NULL,
  void_reason VARCHAR(255) NULL,
  voided_on DATE NULL,
  is_contingency BOOLEAN NOT NULL DEFAULT FALSE,
  replaces_receipt_id CHAR(36) COLLATE utf8mb4_bin NULL,
  replaced_by_receipt_id CHAR(36) COLLATE utf8mb4_bin NULL,
  dgii_status ENUM('NOT_APPLICABLE', 'PENDING', 'SENDING', 'SENT', 'ACCEPTED', 'CONDITIONAL', 'REJECTED') NOT NULL DEFAULT 'NOT_APPLICABLE',
  dgii_sent_as ENUM('ECF', 'RFCE') NULL,
  dgii_track_id VARCHAR(80) NULL,
  dgii_message TEXT NULL,
  dgii_attempts INT NOT NULL DEFAULT 0,
  dgii_locked_at DATETIME NULL,
  dgii_updated_at DATETIME NULL,
  security_code CHAR(6) COLLATE utf8mb4_bin NULL,
  signed_at VARCHAR(19) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_fiscal_receipts_ncf (business_id, ncf, dgii_environment),
  INDEX idx_fiscal_receipts_period (business_id, issued_on, kind),
  INDEX idx_fiscal_receipts_shift (business_id, shift_id),
  INDEX idx_fiscal_receipts_sale (business_id, sale_id),
  INDEX idx_fiscal_receipts_dgii (business_id, dgii_status, created_at),
  INDEX idx_fiscal_receipts_modified (modified_receipt_id),
  CONSTRAINT fk_fiscal_receipts_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_fiscal_receipts_sequence FOREIGN KEY (sequence_id) REFERENCES ncf_sequences(id),
  CONSTRAINT fk_fiscal_receipts_modified FOREIGN KEY (modified_receipt_id) REFERENCES fiscal_receipts(id),
  CONSTRAINT fk_fiscal_receipts_replaces FOREIGN KEY (replaces_receipt_id) REFERENCES fiscal_receipts(id),
  CONSTRAINT fk_fiscal_receipts_replaced_by FOREIGN KEY (replaced_by_receipt_id) REFERENCES fiscal_receipts(id),
  CONSTRAINT chk_fiscal_receipts_total CHECK (total_cents = taxed18_cents + taxed16_cents + taxed0_cents + exempt_cents + itbis18_cents + itbis16_cents + selective_tax_cents + other_taxes_cents + tip_cents),
  CONSTRAINT chk_fiscal_receipts_paid CHECK (cash_cents + transfer_cents + card_cents + credit_cents + gift_cents + barter_cents + other_forms_cents = total_cents),
  CONSTRAINT chk_fiscal_receipts_note CHECK (kind NOT IN ('NOTA_DEBITO', 'NOTA_CREDITO') OR modified_ncf IS NOT NULL),
  CONSTRAINT chk_fiscal_receipts_void CHECK (status <> 'VOIDED' OR (void_code IS NOT NULL AND voided_on IS NOT NULL))
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS fiscal_receipt_lines (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  receipt_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  line_number INT NOT NULL,
  item_name VARCHAR(150) NOT NULL,
  is_service BOOLEAN NOT NULL DEFAULT FALSE,
  billing_indicator TINYINT NOT NULL,
  quantity DECIMAL(12,2) NOT NULL,
  unit_price_cents BIGINT NOT NULL,
  discount_cents BIGINT NOT NULL DEFAULT 0,
  amount_cents BIGINT NOT NULL,
  base_cents BIGINT NOT NULL,
  itbis_cents BIGINT NOT NULL DEFAULT 0,
  itbis_withheld_cents BIGINT NOT NULL DEFAULT 0,
  isr_withheld_cents BIGINT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_fiscal_receipt_lines_number (receipt_id, line_number),
  INDEX idx_fiscal_receipt_lines_business (business_id),
  CONSTRAINT fk_fiscal_receipt_lines_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_fiscal_receipt_lines_receipt FOREIGN KEY (receipt_id) REFERENCES fiscal_receipts(id),
  CONSTRAINT chk_fiscal_receipt_lines_indicator CHECK (billing_indicator BETWEEN 1 AND 4)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ecf_files (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  receipt_id CHAR(36) COLLATE utf8mb4_bin NULL,
  kind ENUM('ECF', 'RFCE', 'ANECF', 'ACECF', 'RECEIVED') NOT NULL,
  file_name VARCHAR(80) NOT NULL,
  xml MEDIUMTEXT NOT NULL,
  sha256 CHAR(64) NOT NULL,
  retain_until DATE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ecf_files_receipt (business_id, receipt_id, kind),
  CONSTRAINT fk_ecf_files_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_ecf_files_receipt FOREIGN KEY (receipt_id) REFERENCES fiscal_receipts(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ecf_transmissions (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  receipt_id CHAR(36) COLLATE utf8mb4_bin NULL,
  service VARCHAR(30) NOT NULL,
  dgii_environment VARCHAR(8) NOT NULL,
  outcome VARCHAR(20) NOT NULL,
  http_status INT NULL,
  response TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ecf_transmissions_receipt (business_id, receipt_id, created_at),
  CONSTRAINT fk_ecf_transmissions_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_ecf_transmissions_receipt FOREIGN KEY (receipt_id) REFERENCES fiscal_receipts(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS contingencia_queue (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  receipt_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  action ENUM('REPLACE_WITH_ECF', 'RESEND_ECF') NOT NULL,
  status ENUM('PENDING', 'PROCESSING', 'DONE', 'FAILED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
  attempts INT NOT NULL DEFAULT 0,
  next_attempt_at DATETIME NOT NULL,
  locked_at DATETIME NULL,
  last_error VARCHAR(500) NULL,
  result_receipt_id CHAR(36) COLLATE utf8mb4_bin NULL,
  completed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_contingencia_queue_receipt (receipt_id, action),
  INDEX idx_contingencia_queue_pending (business_id, status, next_attempt_at),
  CONSTRAINT fk_contingencia_queue_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_contingencia_queue_receipt FOREIGN KEY (receipt_id) REFERENCES fiscal_receipts(id),
  CONSTRAINT fk_contingencia_queue_result FOREIGN KEY (result_receipt_id) REFERENCES fiscal_receipts(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ncf_range_voids (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  series ENUM('B', 'E') NOT NULL,
  doc_type CHAR(2) NOT NULL,
  dgii_environment VARCHAR(8) NOT NULL DEFAULT '',
  number_from BIGINT NOT NULL,
  number_to BIGINT NOT NULL,
  void_code CHAR(2) NOT NULL,
  voided_on DATE NOT NULL,
  dgii_status ENUM('NOT_APPLICABLE', 'PENDING', 'ACCEPTED', 'REJECTED') NOT NULL DEFAULT 'NOT_APPLICABLE',
  dgii_message TEXT NULL,
  file_id CHAR(36) COLLATE utf8mb4_bin NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ncf_range_voids_period (business_id, voided_on),
  CONSTRAINT fk_ncf_range_voids_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_ncf_range_voids_file FOREIGN KEY (file_id) REFERENCES ecf_files(id),
  CONSTRAINT chk_ncf_range_voids_range CHECK (number_from >= 1 AND number_to >= number_from)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS received_ecf (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  file_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  issuer_rnc VARCHAR(11) NOT NULL,
  issuer_name VARCHAR(150) NOT NULL,
  encf CHAR(13) NOT NULL,
  doc_type CHAR(2) NOT NULL,
  modified_ncf VARCHAR(19) NULL,
  issued_on DATE NOT NULL,
  goods_cents BIGINT NOT NULL DEFAULT 0,
  services_cents BIGINT NOT NULL DEFAULT 0,
  itbis_cents BIGINT NOT NULL DEFAULT 0,
  selective_tax_cents BIGINT NOT NULL DEFAULT 0,
  other_taxes_cents BIGINT NOT NULL DEFAULT 0,
  tip_cents BIGINT NOT NULL DEFAULT 0,
  total_cents BIGINT NOT NULL,
  signature_valid BOOLEAN NOT NULL,
  approval_status ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
  rejection_reason VARCHAR(250) NULL,
  approved_at DATETIME NULL,
  acecf_file_id CHAR(36) COLLATE utf8mb4_bin NULL,
  dgii_status ENUM('NOT_SENT', 'ACCEPTED', 'REJECTED', 'ERROR') NOT NULL DEFAULT 'NOT_SENT',
  dgii_message TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_received_ecf_encf (business_id, issuer_rnc, encf),
  INDEX idx_received_ecf_period (business_id, issued_on),
  CONSTRAINT fk_received_ecf_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_received_ecf_file FOREIGN KEY (file_id) REFERENCES ecf_files(id),
  CONSTRAINT fk_received_ecf_acecf FOREIGN KEY (acecf_file_id) REFERENCES ecf_files(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS supplier_documents (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  source ENUM('MANUAL', 'SELF_ISSUED', 'RECEIVED_ECF') NOT NULL DEFAULT 'MANUAL',
  receipt_id CHAR(36) COLLATE utf8mb4_bin NULL,
  received_ecf_id CHAR(36) COLLATE utf8mb4_bin NULL,
  expense_id CHAR(36) COLLATE utf8mb4_bin NULL,
  period CHAR(6) NOT NULL,
  supplier_tax_id VARCHAR(11) NOT NULL,
  supplier_name VARCHAR(150) NULL,
  purchase_type TINYINT NOT NULL,
  ncf VARCHAR(19) NOT NULL,
  modified_ncf VARCHAR(19) NULL,
  invoice_date DATE NOT NULL,
  payment_date DATE NULL,
  services_cents BIGINT NOT NULL DEFAULT 0,
  goods_cents BIGINT NOT NULL DEFAULT 0,
  itbis_cents BIGINT NOT NULL DEFAULT 0,
  itbis_withheld_cents BIGINT NOT NULL DEFAULT 0,
  itbis_proportional_cents BIGINT NOT NULL DEFAULT 0,
  itbis_to_cost_cents BIGINT NOT NULL DEFAULT 0,
  isr_retention_type TINYINT NULL,
  isr_withheld_cents BIGINT NOT NULL DEFAULT 0,
  selective_tax_cents BIGINT NOT NULL DEFAULT 0,
  other_taxes_cents BIGINT NOT NULL DEFAULT 0,
  tip_cents BIGINT NOT NULL DEFAULT 0,
  payment_form TINYINT NOT NULL,
  status ENUM('ACTIVE', 'VOIDED') NOT NULL DEFAULT 'ACTIVE',
  void_lock TINYINT GENERATED ALWAYS AS (IF(status = 'ACTIVE', 1, NULL)) STORED,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_supplier_documents_ncf (business_id, supplier_tax_id, ncf, void_lock),
  INDEX idx_supplier_documents_period (business_id, period, status),
  CONSTRAINT fk_supplier_documents_business FOREIGN KEY (business_id) REFERENCES businesses(id),
  CONSTRAINT fk_supplier_documents_receipt FOREIGN KEY (receipt_id) REFERENCES fiscal_receipts(id),
  CONSTRAINT fk_supplier_documents_received FOREIGN KEY (received_ecf_id) REFERENCES received_ecf(id),
  CONSTRAINT chk_supplier_documents_type CHECK (purchase_type BETWEEN 1 AND 11),
  CONSTRAINT chk_supplier_documents_form CHECK (payment_form BETWEEN 1 AND 7),
  CONSTRAINT chk_supplier_documents_isr CHECK (isr_retention_type IS NULL OR isr_retention_type BETWEEN 1 AND 9),
  CONSTRAINT chk_supplier_documents_itbis CHECK (itbis_withheld_cents <= itbis_cents AND itbis_to_cost_cents + itbis_proportional_cents <= itbis_cents)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS it1_adjustments (
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  period CHAR(6) NOT NULL,
  previous_credit_cents BIGINT NOT NULL DEFAULT 0,
  card_withholding_cents BIGINT NOT NULL DEFAULT 0,
  other_payments_cents BIGINT NOT NULL DEFAULT 0,
  import_itbis_cents BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (business_id, period),
  CONSTRAINT fk_it1_adjustments_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS fiscal_z_reports (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  shift_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  z_number INT NOT NULL,
  business_date DATE NOT NULL,
  payload MEDIUMTEXT NOT NULL,
  previous_hash CHAR(64) NULL,
  hash CHAR(64) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_fiscal_z_reports_shift (shift_id),
  UNIQUE KEY uq_fiscal_z_reports_number (business_id, z_number),
  INDEX idx_fiscal_z_reports_date (business_id, business_date),
  CONSTRAINT fk_fiscal_z_reports_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

ALTER TABLE catalog_items ADD COLUMN billing_indicator TINYINT NOT NULL DEFAULT 1;
ALTER TABLE sale_items ADD COLUMN billing_indicator TINYINT NOT NULL DEFAULT 1;
ALTER TABLE sales ADD COLUMN card_cents INT NOT NULL DEFAULT 0;

ALTER TABLE fiscal_receipts ADD CONSTRAINT fk_fiscal_receipts_shift FOREIGN KEY (shift_id) REFERENCES shifts(id);
ALTER TABLE fiscal_receipts ADD CONSTRAINT fk_fiscal_receipts_sale FOREIGN KEY (sale_id) REFERENCES sales(id);
ALTER TABLE fiscal_receipts ADD CONSTRAINT fk_fiscal_receipts_expense FOREIGN KEY (expense_id) REFERENCES expenses(id);
ALTER TABLE supplier_documents ADD CONSTRAINT fk_supplier_documents_expense FOREIGN KEY (expense_id) REFERENCES expenses(id);
ALTER TABLE fiscal_z_reports ADD CONSTRAINT fk_fiscal_z_reports_shift FOREIGN KEY (shift_id) REFERENCES shifts(id);
