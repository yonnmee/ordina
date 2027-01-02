/** Historial de quién hizo qué (db/migrations/020_historial.sql). */
export const AUDIT_LOG_TABLE = `CREATE TABLE IF NOT EXISTS audit_log (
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
  ) ENGINE=InnoDB`;
