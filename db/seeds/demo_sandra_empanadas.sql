-- Sandra Empanadas como un negocio MÁS de Ordina (no es parte del código).
--
-- Registra a Sandra como primer usuario y dueña de su negocio, con la misma estructura pública que cualquier
-- cliente nuevo (users + businesses + business_members + catálogo, categorías, bancos y ajustes), y su catálogo de ejemplo.
--
-- ANTES de correrlo:
--   1. Genera el hash de la contraseña de Sandra (la contraseña NO queda escrita en ningún archivo):
--        node scripts/hash-password.mjs "la-contraseña-de-sandra"
--      y pega el resultado en @owner_password_hash.
--   2. Ajusta @owner_email.
-- Si no cambias el hash, nadie puede entrar con esa cuenta (el valor de relleno no coincide con ninguna contraseña).
--
-- Es seguro correrlo más de una vez: no repite filas ni cambia una contraseña ya guardada.
-- Si la base ya tenía datos de Sandra de antes de ser multi-negocio, los ids de abajo coinciden con los de antes:
-- esas filas no se duplican y luego se asocian al negocio con la PARTE B de db/migrations/009_multitenant.sql
-- (o con LEGACY_BUSINESS_SLUG=sandra-empanadas en las variables de entorno).

USE ordina;

SET @owner_email = 'sandra@example.com';
SET @owner_name = 'Sandra';
SET @owner_password_hash = 'REEMPLAZAR-con-la-salida-de-scripts/hash-password.mjs';

SET @uid = '00000000-0000-4000-8000-00000000a001';
SET @bid = '00000000-0000-4000-8000-00000000b001';

INSERT IGNORE INTO users (id, full_name, email, password_hash)
VALUES (@uid, @owner_name, @owner_email, @owner_password_hash);

INSERT IGNORE INTO businesses (id, owner_user_id, name, slug, currency_symbol)
VALUES (@bid, @uid, 'Sandra Empanadas', 'sandra-empanadas', 'RD$');

INSERT IGNORE INTO business_members (id, business_id, user_id, role)
VALUES ('00000000-0000-4000-8000-00000000c001', @bid, @uid, 'OWNER');

-- Canales de venta de este negocio y correo de alertas (opcional).
INSERT IGNORE INTO business_settings (business_id, setting_key, setting_value)
VALUES (@bid, 'active_channels', 'counter,whatsapp,app');

-- Categorías de gastos y de productos.
INSERT IGNORE INTO expense_categories (id, business_id, name) VALUES
  ('insumos', @bid, 'Insumos'),
  ('gas', @bid, 'Gas'),
  ('empaques', @bid, 'Empaques'),
  ('delivery', @bid, 'Delivery'),
  ('otros', @bid, 'Otros');

INSERT IGNORE INTO product_categories (id, business_id, name) VALUES
  ('empanadas', @bid, 'Empanadas'),
  ('quipes', @bid, 'Quipes'),
  ('picaderas', @bid, 'Picaderas');

-- Catálogo (precios en centavos).
INSERT IGNORE INTO catalog_items (id, business_id, name, category, price_cents, is_active) VALUES
  ('emp-pollo', @bid, 'Empanada de pollo', 'empanadas', 7500, TRUE),
  ('emp-res', @bid, 'Empanada de res', 'empanadas', 7500, TRUE),
  ('quipe-res', @bid, 'Quipe de res', 'quipes', 8000, TRUE),
  ('picadera-mediana', @bid, 'Picadera mediana', 'picaderas', 120000, TRUE);

-- Bancos para transferencias (los datos de la cuenta se completan en AJUSTES).
INSERT IGNORE INTO bank_accounts (id, business_id, bank_name) VALUES
  ('banreservas', @bid, 'Banreservas'),
  ('popular', @bid, 'Popular');

-- Insumos de inventario (solo los que todavía no existen por nombre).
INSERT INTO inventory_items (id, business_id, name, unit, stock_qty, min_stock_qty, status)
SELECT UUID(), @bid, v.name, v.unit, 0.00, v.min_qty, 'active'
FROM (
  SELECT 'Harina de trigo' AS name, 'lb' AS unit, 10.00 AS min_qty
  UNION ALL SELECT 'Aceite para freir', 'l', 4.00
  UNION ALL SELECT 'Queso cheddar', 'lb', 5.00
  UNION ALL SELECT 'Pollo desmenuzado', 'lb', 5.00
  UNION ALL SELECT 'Carne molida', 'lb', 5.00
  UNION ALL SELECT 'Jamon', 'lb', 3.00
  UNION ALL SELECT 'Sal', 'lb', 2.00
  UNION ALL SELECT 'Fundas de papel', 'unit', 100.00
  UNION ALL SELECT 'Servilletas', 'unit', 200.00
  UNION ALL SELECT 'Cajas para picadera', 'unit', 25.00
) v
WHERE NOT EXISTS (SELECT 1 FROM inventory_items i WHERE i.name = v.name);

SELECT b.name AS negocio, u.email AS dueno, m.role
FROM businesses b
JOIN business_members m ON m.business_id = b.id
JOIN users u ON u.id = m.user_id
WHERE b.id = @bid;
