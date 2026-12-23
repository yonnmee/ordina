-- 009: Ordina pasa de un solo negocio a MUCHOS negocios (SaaS multi-tenant).
--
-- La app aplica estos mismos pasos sola al arrancar (src/lib/schema.ts → addTenantColumns / finishTenancy),
-- pero puedes correrlos a mano si tu usuario de la base no tiene permisos CREATE/ALTER.
--
-- ORDEN (base que ya tenía datos de un solo negocio):
--   1. Corre la PARTE A de este archivo (tablas nuevas y columnas business_id aceptando NULL).
--   2. Crea el negocio dueño de esos datos con db/seeds/demo_sandra_empanadas.sql (o registrándote en /register).
--   3. Corre la PARTE B con @legacy_slug igual al slug de ese negocio: le pasa todos los datos viejos.
--   4. Corre la PARTE C: business_id pasa a ser obligatorio, con llave foránea y los índices por negocio.
-- En una base NUEVA no necesitas nada de esto: usa db/schema.sql.
--
-- Nunca borra datos de ventas, gastos, pedidos ni inventario.

-- ══════════ PARTE A · tablas nuevas y columnas ══════════

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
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

CREATE TABLE IF NOT EXISTS business_settings (
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  setting_key VARCHAR(60) NOT NULL,
  setting_value TEXT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (business_id, setting_key),
  CONSTRAINT fk_settings_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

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

-- business_id (todavía aceptando NULL) en cada tabla operativa.
ALTER TABLE catalog_items ADD COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NULL, ADD COLUMN sku VARCHAR(60) NULL;
ALTER TABLE shifts ADD COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NULL;
ALTER TABLE sales ADD COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NULL;
ALTER TABLE sale_items ADD COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NULL;
ALTER TABLE expenses ADD COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NULL;
ALTER TABLE shift_closings ADD COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NULL;
ALTER TABLE product_categories ADD COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NULL;
ALTER TABLE expense_categories ADD COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NULL;
ALTER TABLE bank_accounts ADD COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NULL;
ALTER TABLE orders ADD COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NULL;
ALTER TABLE order_items ADD COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NULL;
ALTER TABLE inventory_items ADD COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NULL;
ALTER TABLE inventory_movements ADD COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NULL;

-- ══════════ PARTE B · los datos de antes pasan a su negocio ══════════
-- (corre antes el seed o registra el negocio dueño de esos datos)

SET @legacy_slug = 'sandra-empanadas';
SET @bid = (SELECT id FROM businesses WHERE slug = @legacy_slug LIMIT 1);
-- Si @bid sale NULL, el negocio no existe todavía: no sigas.
SELECT @bid AS negocio_que_hereda_los_datos;

UPDATE catalog_items SET business_id = @bid WHERE business_id IS NULL;
UPDATE product_categories SET business_id = @bid WHERE business_id IS NULL;
UPDATE expense_categories SET business_id = @bid WHERE business_id IS NULL;
UPDATE bank_accounts SET business_id = @bid WHERE business_id IS NULL;
UPDATE shifts SET business_id = @bid WHERE business_id IS NULL;
UPDATE sales SET business_id = @bid WHERE business_id IS NULL;
UPDATE sale_items SET business_id = @bid WHERE business_id IS NULL;
UPDATE expenses SET business_id = @bid WHERE business_id IS NULL;
UPDATE shift_closings SET business_id = @bid WHERE business_id IS NULL;
UPDATE orders SET business_id = @bid WHERE business_id IS NULL;
UPDATE order_items SET business_id = @bid WHERE business_id IS NULL;
UPDATE inventory_items SET business_id = @bid WHERE business_id IS NULL;
UPDATE inventory_movements SET business_id = @bid WHERE business_id IS NULL;

-- Ajustes de antes (correo del admin para alertas) al negocio.
INSERT IGNORE INTO business_settings (business_id, setting_key, setting_value)
SELECT @bid, setting_key, setting_value FROM app_settings;

-- Contador de números de orden de ese negocio: sigue después del número más alto.
INSERT IGNORE INTO order_counters (name, value)
SELECT CONCAT('o:', @bid), COALESCE(MAX(order_number), 0) FROM orders WHERE business_id = @bid;

-- Comprobación: todas deben dar 0.
SELECT 'catalog_items' AS tabla, COUNT(*) AS sin_negocio FROM catalog_items WHERE business_id IS NULL
UNION ALL SELECT 'shifts', COUNT(*) FROM shifts WHERE business_id IS NULL
UNION ALL SELECT 'sales', COUNT(*) FROM sales WHERE business_id IS NULL
UNION ALL SELECT 'sale_items', COUNT(*) FROM sale_items WHERE business_id IS NULL
UNION ALL SELECT 'expenses', COUNT(*) FROM expenses WHERE business_id IS NULL
UNION ALL SELECT 'shift_closings', COUNT(*) FROM shift_closings WHERE business_id IS NULL
UNION ALL SELECT 'orders', COUNT(*) FROM orders WHERE business_id IS NULL
UNION ALL SELECT 'inventory_items', COUNT(*) FROM inventory_items WHERE business_id IS NULL;

-- ══════════ PARTE C · obligatorio + llaves foráneas + índices por negocio ══════════

ALTER TABLE catalog_items MODIFY COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE shifts MODIFY COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE sales MODIFY COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE sale_items MODIFY COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE expenses MODIFY COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE shift_closings MODIFY COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE product_categories MODIFY COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE expense_categories MODIFY COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE bank_accounts MODIFY COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE orders MODIFY COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE order_items MODIFY COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE inventory_items MODIFY COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;
ALTER TABLE inventory_movements MODIFY COLUMN business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL;

ALTER TABLE catalog_items ADD CONSTRAINT fk_catalog_items_business FOREIGN KEY (business_id) REFERENCES businesses(id);
ALTER TABLE shifts ADD CONSTRAINT fk_shifts_business FOREIGN KEY (business_id) REFERENCES businesses(id);
ALTER TABLE sales ADD CONSTRAINT fk_sales_business FOREIGN KEY (business_id) REFERENCES businesses(id);
ALTER TABLE sale_items ADD CONSTRAINT fk_sale_items_business FOREIGN KEY (business_id) REFERENCES businesses(id);
ALTER TABLE expenses ADD CONSTRAINT fk_expenses_business FOREIGN KEY (business_id) REFERENCES businesses(id);
ALTER TABLE shift_closings ADD CONSTRAINT fk_shift_closings_business FOREIGN KEY (business_id) REFERENCES businesses(id);
ALTER TABLE product_categories ADD CONSTRAINT fk_product_categories_business FOREIGN KEY (business_id) REFERENCES businesses(id);
ALTER TABLE expense_categories ADD CONSTRAINT fk_expense_categories_business FOREIGN KEY (business_id) REFERENCES businesses(id);
ALTER TABLE bank_accounts ADD CONSTRAINT fk_bank_accounts_business FOREIGN KEY (business_id) REFERENCES businesses(id);
ALTER TABLE orders ADD CONSTRAINT fk_orders_business FOREIGN KEY (business_id) REFERENCES businesses(id);
ALTER TABLE order_items ADD CONSTRAINT fk_order_items_business FOREIGN KEY (business_id) REFERENCES businesses(id);
ALTER TABLE inventory_items ADD CONSTRAINT fk_inventory_items_business FOREIGN KEY (business_id) REFERENCES businesses(id);
ALTER TABLE inventory_movements ADD CONSTRAINT fk_inventory_movements_business FOREIGN KEY (business_id) REFERENCES businesses(id);

-- Índices por negocio. Los únicos globales de antes se reemplazan por los de (business_id, …).
ALTER TABLE catalog_items ADD INDEX idx_catalog_business_active (business_id, is_active), ADD UNIQUE INDEX uq_catalog_business_sku (business_id, sku);
ALTER TABLE shifts ADD INDEX idx_shifts_business_status (business_id, status, opened_at);
ALTER TABLE shifts ADD UNIQUE INDEX one_open_shift_per_business (business_id, open_lock);  -- un solo turno abierto POR negocio
ALTER TABLE shifts DROP INDEX one_open_shift_at_a_time;
ALTER TABLE sales ADD INDEX idx_sales_business_shift (business_id, shift_id, status);
ALTER TABLE sale_items ADD INDEX idx_sale_items_business (business_id, sale_id);
ALTER TABLE expenses ADD INDEX idx_expenses_business_shift (business_id, shift_id, status);
ALTER TABLE shift_closings ADD INDEX idx_closings_business (business_id, shift_id);
ALTER TABLE product_categories ADD UNIQUE INDEX uq_product_categories_business_name (business_id, name);
ALTER TABLE product_categories DROP INDEX uq_product_categories_name;
ALTER TABLE expense_categories ADD UNIQUE INDEX uq_expense_categories_business_name (business_id, name);
ALTER TABLE expense_categories DROP INDEX uq_expense_categories_name;
ALTER TABLE bank_accounts ADD INDEX idx_banks_business (business_id);
ALTER TABLE orders ADD INDEX idx_orders_business_status (business_id, status, created_at);
ALTER TABLE orders ADD UNIQUE INDEX uq_orders_business_number (business_id, order_number);
ALTER TABLE orders DROP INDEX uq_orders_order_number;
ALTER TABLE orders ADD UNIQUE INDEX uq_orders_business_external (business_id, external_order_id);
ALTER TABLE orders DROP INDEX uq_orders_external_order_id;
ALTER TABLE order_items ADD INDEX idx_order_items_business (business_id, order_id);
ALTER TABLE inventory_items ADD INDEX idx_inventory_business (business_id, status);
ALTER TABLE inventory_movements ADD INDEX idx_inv_mov_business (business_id, created_at);
