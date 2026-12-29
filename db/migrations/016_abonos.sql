-- 016: abonos de pedidos como dinero recibido.
-- La app lo aplica sola al arrancar (src/lib/schema.ts); este archivo es para correrlo a mano si hace falta.
-- Solo agrega: no cambia ventas, cierres ni pedidos que ya existen. Los ALTER dan "Duplicate" si ya se corrió: se puede ignorar.
--
-- Cada abono es una fila con el turno en que entró y su método. Al cobrar el pedido sale UNA venta por el total, y
-- prepaid_* dice qué parte ya había entrado como abono: esa parte no se vuelve a sumar a la caja.

CREATE TABLE IF NOT EXISTS order_deposits (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  order_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  shift_id CHAR(36) COLLATE utf8mb4_bin NULL,
  kind ENUM('deposit', 'refund') NOT NULL DEFAULT 'deposit',
  method VARCHAR(20) NULL,
  amount_cents INT NOT NULL,
  transfer_bank VARCHAR(40) NULL,
  status ENUM('active', 'refunded', 'voided') NOT NULL DEFAULT 'active',
  void_reason TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_deposits_business_shift (business_id, shift_id),
  INDEX idx_deposits_business_order (business_id, order_id),
  CONSTRAINT chk_deposits_amount_positive CHECK (amount_cents > 0),
  CONSTRAINT chk_deposits_void_reason CHECK (status <> 'voided' OR void_reason IS NOT NULL)
) ENGINE=InnoDB;

ALTER TABLE sales ADD COLUMN prepaid_cash_cents INT NOT NULL DEFAULT 0;
ALTER TABLE sales ADD COLUMN prepaid_transfer_cents INT NOT NULL DEFAULT 0;
ALTER TABLE shift_closings ADD COLUMN deposits_cash_cents INT NOT NULL DEFAULT 0;
ALTER TABLE shift_closings ADD COLUMN deposits_transfer_cents INT NOT NULL DEFAULT 0;

-- Abonos que ya estaban anotados: quedan sin turno ni método, porque nunca entraron a un cuadre. No suman en ninguna
-- caja, pero sí se restan al cobrar el pedido. El id es el del pedido, así correrlo dos veces no los duplica.
INSERT IGNORE INTO order_deposits (id, business_id, order_id, kind, amount_cents, created_at)
SELECT o.id, o.business_id, o.id, 'deposit', o.deposit_cents, o.created_at
  FROM orders o
 WHERE o.deposit_cents > 0 AND o.business_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM order_deposits d WHERE d.order_id = o.id);
