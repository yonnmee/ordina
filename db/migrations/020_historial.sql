-- 020: historial de quién hizo qué.
-- La app aplica esto sola al arrancar (src/lib/schema.ts); este archivo es para correrlo a mano si hace falta.
-- Solo agrega una tabla. No cambia ni borra datos.

-- Solo se agrega, nunca se edita ni se borra. Guarda el nombre y el rol de quien actuó en ese momento.
-- No guarda contraseñas, códigos, claves ni direcciones IP.
CREATE TABLE IF NOT EXISTS audit_log (
  id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  business_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  user_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
  actor_name VARCHAR(120) NOT NULL,
  actor_role VARCHAR(10) NOT NULL,
  action VARCHAR(40) NOT NULL,
  entity VARCHAR(30) NULL,
  entity_id VARCHAR(80) NULL,
  detail VARCHAR(300) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_log_business (business_id, created_at)
) ENGINE=InnoDB;
