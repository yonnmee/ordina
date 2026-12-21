-- 007: número de orden corto (000124) y hora real de entrega en pedidos.
-- Solo agrega (no borra ni cambia datos). La app intenta aplicarlo sola al arrancar;
-- si el usuario de la base no tiene permiso ALTER/CREATE, córrelo a mano una vez en TiDB.
-- Si una columna, índice o tabla ya existe, ese paso da error "Duplicate": se puede ignorar.
--
-- Los pedidos viejos quedan sin número (se siguen viendo con su referencia A-XXXXXX).

-- Contador de números de orden (uno para todos los pedidos, de la app y de mostrador/WhatsApp).
CREATE TABLE IF NOT EXISTS order_counters (
  name VARCHAR(40) NOT NULL PRIMARY KEY,
  value INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

ALTER TABLE orders ADD COLUMN order_number INT NULL;
ALTER TABLE orders ADD UNIQUE INDEX uq_orders_order_number (order_number);

-- Cuándo se entregó de verdad (se llena al marcar "Entregado").
ALTER TABLE orders ADD COLUMN delivered_at DATETIME NULL;
