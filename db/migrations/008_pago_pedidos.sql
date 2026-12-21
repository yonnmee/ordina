-- 008: pago de pedidos separado de la entrega (columna "Pago" en PEDIDOS).
-- Solo agrega una columna. La app intenta aplicarlo sola al arrancar;
-- si el usuario de la base no tiene permiso ALTER, córrelo a mano una vez en TiDB.

-- Cuándo se marcó el pedido como pagado (null = pendiente de pago).
ALTER TABLE orders ADD COLUMN paid_at DATETIME NULL;

-- Pedidos ya entregados con "Ya cobrado" (sin venta ligada) cuentan como pagados.
-- Correr una sola vez, justo después de agregar la columna.
UPDATE orders SET paid_at = COALESCE(delivered_at, created_at)
 WHERE status = 'delivered' AND sale_id IS NULL AND paid_at IS NULL;
