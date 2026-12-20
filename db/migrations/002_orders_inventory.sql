CREATE TABLE IF NOT EXISTS orders (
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
);

CREATE TABLE IF NOT EXISTS order_items (
  id CHAR(36) COLLATE utf8mb4_bin PRIMARY KEY,
  order_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  catalog_item_id VARCHAR(100) COLLATE utf8mb4_bin NULL,
  item_name VARCHAR(120) NOT NULL,
  qty INT NOT NULL,
  unit_price_cents INT NOT NULL,
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  CONSTRAINT fk_order_items_catalog FOREIGN KEY (catalog_item_id) REFERENCES catalog_items(id)
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id CHAR(36) COLLATE utf8mb4_bin PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  unit VARCHAR(20) NOT NULL,
  stock_qty DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  min_stock_qty DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS inventory_movements (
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
  CONSTRAINT fk_inv_mov_item FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id),
  CONSTRAINT fk_inv_mov_shift FOREIGN KEY (shift_id) REFERENCES shifts(id),
  CONSTRAINT fk_inv_mov_expense FOREIGN KEY (expense_id) REFERENCES expenses(id),
  CONSTRAINT fk_inv_mov_sale FOREIGN KEY (sale_id) REFERENCES sales(id)
);