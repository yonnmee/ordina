-- 006: descuentos en el cobro de VENTA.
-- Hasta 5 % sin autorización; de 6 % a 10 % con la contraseña del admin; máximo 10 %.
-- Solo agrega columnas (las ventas viejas quedan con 0 / FALSE). La app intenta aplicarlo sola al arrancar;
-- si el usuario de la base no tiene permiso ALTER, córrelo a mano una vez en TiDB.
-- Si una columna ya existe, ese ALTER da error "Duplicate": se puede ignorar.
--
-- sales.total_cents sigue siendo lo cobrado (ya con el descuento restado), así el cuadre de caja
-- y los reportes no cambian. El subtotal antes del descuento es total_cents + discount_cents.

ALTER TABLE sales ADD COLUMN discount_percent TINYINT NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN discount_cents INT NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN discount_authorized BOOLEAN NOT NULL DEFAULT FALSE;
