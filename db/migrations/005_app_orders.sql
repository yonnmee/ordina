-- 005: pedidos que llegan desde la app o el sitio web de un negocio (canal "App").
-- Solo agrega (no borra ni cambia datos). La app intenta aplicarlo sola al arrancar;
-- si el usuario de la base no tiene permiso ALTER, córrelo a mano una vez en TiDB.
-- Si una columna o índice ya existe, ese ALTER da error "Duplicate": se puede ignorar.

-- Nuevo valor 'app' al final de la lista (TiDB y MySQL lo permiten sin reescribir datos).
ALTER TABLE orders MODIFY COLUMN channel ENUM('counter', 'whatsapp', 'app') NOT NULL DEFAULT 'whatsapp';
ALTER TABLE sales MODIFY COLUMN channel ENUM('counter', 'whatsapp', 'app') NOT NULL;

-- Identificador que genera la app: evita pedidos duplicados por un doble toque.
ALTER TABLE orders ADD COLUMN external_order_id VARCHAR(64) NULL;
ALTER TABLE orders ADD UNIQUE INDEX uq_orders_external_order_id (external_order_id);

-- Datos del modal "Mi pedido".
ALTER TABLE orders ADD COLUMN fulfillment VARCHAR(20) NULL;          -- 'recoger' o 'delivery'
ALTER TABLE orders ADD COLUMN delivery_address VARCHAR(300) NULL;    -- dirección o referencia
ALTER TABLE orders ADD COLUMN payment_method VARCHAR(20) NULL;       -- 'efectivo' o 'transferencia'
ALTER TABLE orders ADD COLUMN cash_tendered_cents INT NULL;          -- "¿Con cuánto vas a pagar?"
