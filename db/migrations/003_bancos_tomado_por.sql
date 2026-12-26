-- 003: bancos para transferencias y "Tomado por" en pedidos.
-- Solo agrega (no borra ni cambia datos). La app intenta aplicarlo sola al arrancar;
-- si el usuario de la base no tiene permiso ALTER/CREATE, córrelo a mano una vez en TiDB.
-- Si una columna ya existe, ese ALTER da error "Duplicate column": se puede ignorar.

CREATE TABLE IF NOT EXISTS bank_accounts (
  id VARCHAR(40) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  bank_name VARCHAR(80) NOT NULL,
  account_holder VARCHAR(120) NULL,
  account_number VARCHAR(40) NULL,
  account_type VARCHAR(20) NULL,
  holder_id VARCHAR(30) NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT IGNORE INTO bank_accounts (id, bank_name) VALUES ('banreservas', 'Banreservas'), ('popular', 'Popular');

-- Banco que recibió la transferencia (en ventas por transferencia o mixtas).
ALTER TABLE sales ADD COLUMN transfer_bank VARCHAR(40) NULL;

-- Quién tomó el pedido (por defecto, quien abrió el turno).
ALTER TABLE orders ADD COLUMN taken_by VARCHAR(100) NULL;
