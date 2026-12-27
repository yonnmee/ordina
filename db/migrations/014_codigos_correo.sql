-- 014: códigos de 6 dígitos por correo (registro y recuperación de contraseña).
-- La app aplica esto sola al arrancar (src/lib/schema.ts); este archivo es para correrlo a mano si hace falta.
-- Si una columna ya existe, su ALTER da error "Duplicate column": se puede ignorar. No cambia ni borra datos.

-- email_verified_at: cuándo se comprobó que el correo es de esa persona (NULL en las cuentas de antes; siguen entrando igual).
-- session_version: sube al cambiar la contraseña, y así se cierran las sesiones que estaban abiertas.
ALTER TABLE users ADD COLUMN email_verified_at DATETIME NULL;
ALTER TABLE users ADD COLUMN session_version INT NOT NULL DEFAULT 0;

-- Del código solo se guarda un HMAC. payload_json lleva los datos del registro pendiente (la contraseña ya va con scrypt)
-- y se borra al usar el código. La cuenta no existe en users hasta que se confirma.
CREATE TABLE IF NOT EXISTS email_codes (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  purpose VARCHAR(20) NOT NULL,
  email VARCHAR(254) NOT NULL,
  code_hash CHAR(64) NOT NULL,
  payload_json TEXT NULL,
  attempts INT NOT NULL DEFAULT 0,
  ip_hash CHAR(64) NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_email_codes_email (email, created_at),
  INDEX idx_email_codes_ip (ip_hash, created_at),
  INDEX idx_email_codes_created (created_at)
) ENGINE=InnoDB;
