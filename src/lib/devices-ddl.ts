/** Dispositivos desde los que se entró a una cuenta (db/migrations/019_dispositivos.sql). */
export const AUTH_DEVICES_TABLE = `CREATE TABLE IF NOT EXISTS auth_devices (
    id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
    user_id CHAR(36) COLLATE utf8mb4_bin NOT NULL,
    secret_hash CHAR(64) NOT NULL,
    label VARCHAR(60) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    revoked_at DATETIME NULL,
    INDEX idx_auth_devices_user (user_id, revoked_at)
  ) ENGINE=InnoDB`;
