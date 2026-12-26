-- Categorías de productos y de gastos administrables desde CONFIGURACIÓN.
-- La app aplica esto sola al arrancar (src/lib/schema.ts); este archivo es la referencia.
USE ordina;

CREATE TABLE IF NOT EXISTS product_categories (
  id VARCHAR(80) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_product_categories_name (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS expense_categories (
  id VARCHAR(80) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_expense_categories_name (name)
) ENGINE=InnoDB;

INSERT IGNORE INTO expense_categories (id, name) VALUES
  ('insumos', 'Insumos'), ('gas', 'Gas'), ('empaques', 'Empaques'), ('delivery', 'Delivery'), ('otros', 'Otros');

INSERT IGNORE INTO product_categories (id, name)
SELECT DISTINCT category, CONCAT(UPPER(LEFT(category, 1)), SUBSTRING(category, 2))
FROM catalog_items;

-- expenses.category pasa de ENUM fijo a texto (sin perder datos), para aceptar categorías nuevas.
ALTER TABLE expenses MODIFY category VARCHAR(80) NOT NULL;
