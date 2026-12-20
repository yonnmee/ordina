USE ordina;

INSERT INTO catalog_items (id, name, category, price_cents, is_active)
VALUES
  ('emp-pollo', 'Empanada de pollo', 'empanadas', 7500, TRUE),
  ('emp-res', 'Empanada de res', 'empanadas', 7500, TRUE),
  ('quipe-res', 'Quipe de res', 'quipes', 8000, TRUE),
  ('picadera-mediana', 'Picadera mediana', 'picaderas', 120000, TRUE)
AS new_row
ON DUPLICATE KEY UPDATE
  name = new_row.name,
  category = new_row.category,
  price_cents = new_row.price_cents,
  is_active = new_row.is_active,
  updated_at = CURRENT_TIMESTAMP;
SELECT id, name, category, price_cents / 100 AS price_rd
FROM ordina.catalog_items;
