-- 004: ajustes generales (por ahora, el correo del admin para alertas de cierre).
-- Solo agrega una tabla nueva; no toca datos. La app la crea sola al arrancar;
-- si el usuario de la base no tiene permiso CREATE, córrelo a mano una vez en TiDB.

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(60) NOT NULL PRIMARY KEY,
  setting_value TEXT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
