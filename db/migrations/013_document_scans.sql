-- 013: subir facturas, recibos y listas de precios desde el teléfono con un QR.
-- La app crea esta tabla sola al arrancar; este archivo es para correrlo a mano si hace falta.
-- Solo se guarda el hash SHA-256 del enlace de un solo uso, y el resultado se borra cuando la computadora lo toma.
CREATE TABLE IF NOT EXISTS document_scans (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  created_by CHAR(36) COLLATE utf8mb4_bin NULL,
  target VARCHAR(20) NOT NULL,
  token_hash CHAR(64) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'waiting',
  attempts INT NOT NULL DEFAULT 0,
  file_name VARCHAR(200) NULL,
  result_json MEDIUMTEXT NULL,
  error VARCHAR(255) NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_document_scans_token (token_hash),
  INDEX idx_document_scans_business (business_id, created_at),
  CONSTRAINT fk_document_scans_business FOREIGN KEY (business_id) REFERENCES businesses(id)
) ENGINE=InnoDB;
