-- 017: receta y costo de cada producto, y descuento de insumos al vender.
-- La app aplica esto sola al arrancar (src/lib/schema.ts); este archivo es para correrlo a mano si hace falta.
-- Solo agrega. Si una columna o índice ya existe, ese ALTER da error "Duplicate" y se puede ignorar (salta también el UPDATE que le sigue).

-- Insumos que lleva cada producto. qty alcanza para catalog_items.recipe_yield unidades.
CREATE TABLE IF NOT EXISTS recipe_items (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  catalog_item_id VARCHAR(100) COLLATE utf8mb4_bin NOT NULL,
  inventory_item_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  qty DECIMAL(10,2) NOT NULL,
  UNIQUE KEY uq_recipe_items_line (business_id, catalog_item_id, inventory_item_id),
  CONSTRAINT fk_recipe_items_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;

-- Costo escrito a mano (NULL = el de la receta) y unidades que salen de la receta.
ALTER TABLE catalog_items ADD COLUMN cost_cents INT NULL;
ALTER TABLE catalog_items ADD COLUMN recipe_yield INT NOT NULL DEFAULT 1;

-- Costo del producto al momento de venderlo. NULL = no se conocía.
ALTER TABLE sale_items ADD COLUMN unit_cost_cents INT NULL;

-- Fracciones vendidas que todavía no llegan a 0.01, y último costo por unidad (sale de las entradas con costo).
ALTER TABLE inventory_items ADD COLUMN pending_usage INT NOT NULL DEFAULT 0;
ALTER TABLE inventory_items ADD COLUMN unit_cost_cents INT NULL;
UPDATE inventory_items i SET i.updated_at = i.updated_at, i.unit_cost_cents = (
  SELECT m.unit_cost_cents FROM inventory_movements m
   WHERE m.inventory_item_id = i.id AND m.movement_type = 'purchase' AND m.unit_cost_cents > 0
   ORDER BY m.created_at DESC, m.id LIMIT 1);

-- Categorías de gastos que son compras de insumos: no se restan de la ganancia, porque ya van en el costo de lo vendido.
ALTER TABLE expense_categories ADD COLUMN is_supply BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE expense_categories SET is_supply = TRUE
 WHERE LOWER(name) IN ('insumos', 'compra de insumos', 'ingredientes', 'materia prima', 'mercancía', 'mercancia');

ALTER TABLE inventory_movements ADD INDEX idx_inv_mov_sale (business_id, sale_id);
