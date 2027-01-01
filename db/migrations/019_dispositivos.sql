-- 019: dispositivos de cada cuenta.
-- La app aplica esto sola al arrancar (src/lib/schema.ts); este archivo es para correrlo a mano si hace falta.
-- Solo agrega una tabla. No cambia ni borra datos.

-- Un dispositivo es un navegador donde ya se entró con un código del correo. secret_hash: HMAC del secreto que guarda su
-- cookie (nunca el secreto). Al cerrarlo desde Ajustes se llena revoked_at y esa sesión deja de servir en la siguiente solicitud.
CREATE TABLE IF NOT EXISTS auth_devices (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  user_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  secret_hash CHAR(64) NOT NULL,
  label VARCHAR(60) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at DATETIME NULL,
  INDEX idx_auth_devices_user (user_id, revoked_at)
) ENGINE=InnoDB;
