-- 010: nombre del cliente en cada venta de VENTA.
-- Las ventas de Mostrador lo exigen (la app lo valida); en WhatsApp es opcional.
-- Así las ventas de mostrador cuentan en "Mejores clientes" de INICIO y del reporte.
-- Solo agrega una columna (las ventas viejas quedan sin cliente, NULL). La app intenta aplicarlo sola al arrancar;
-- si el usuario de la base no tiene permiso ALTER, córrelo a mano una vez en TiDB.
-- Si la columna ya existe, este ALTER da error "Duplicate": se puede ignorar.
--
-- Las ventas que se crean al cobrar un pedido NO llevan cliente aquí: el cliente ya está en orders.customer_name,
-- y así no se cuenta dos veces.

ALTER TABLE sales ADD COLUMN customer_name VARCHAR(120) NULL;
