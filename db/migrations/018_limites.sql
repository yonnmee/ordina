-- 018: límites de uso.
-- La app aplica esto sola al arrancar (src/lib/schema.ts); este archivo es para correrlo a mano si hace falta.
-- Solo agrega dos tablas. No cambia ni borra datos.

-- Contraseñas falladas al entrar (kind 'login') o al autorizar un descuento (kind 'discount').
-- subject_hash: HMAC del correo o del negocio. source_hash: HMAC de la IP o del usuario. Se limpia sola al día.
CREATE TABLE IF NOT EXISTS auth_attempts (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  kind VARCHAR(20) NOT NULL,
  subject_hash CHAR(64) NOT NULL,
  source_hash CHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_auth_attempts_subject (kind, subject_hash, created_at),
  INDEX idx_auth_attempts_source (kind, source_hash, created_at),
  INDEX idx_auth_attempts_created (created_at)
) ENGINE=InnoDB;

-- Documentos leídos por día. scope: id del negocio, o "*" para el total de Ordina.
CREATE TABLE IF NOT EXISTS scan_usage (
  scope VARCHAR(36) COLLATE utf8mb4_bin NOT NULL,
  usage_date DATE NOT NULL,
  used INT NOT NULL DEFAULT 0,
  PRIMARY KEY (scope, usage_date)
) ENGINE=InnoDB;
