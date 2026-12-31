/** Límites de uso (db/migrations/018_limites.sql). Aparte de sus módulos para que schema.ts no dependa de db.ts. */
export const AUTH_ATTEMPTS_TABLE = `CREATE TABLE IF NOT EXISTS auth_attempts (
    id CHAR(36) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
    kind VARCHAR(20) NOT NULL,
    subject_hash CHAR(64) NOT NULL,
    source_hash CHAR(64) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_auth_attempts_subject (kind, subject_hash, created_at),
    INDEX idx_auth_attempts_source (kind, source_hash, created_at),
    INDEX idx_auth_attempts_created (created_at)
  ) ENGINE=InnoDB`;

export const SCAN_USAGE_TABLE = `CREATE TABLE IF NOT EXISTS scan_usage (
    scope VARCHAR(36) COLLATE utf8mb4_bin NOT NULL,
    usage_date DATE NOT NULL,
    used INT NOT NULL DEFAULT 0,
    PRIMARY KEY (scope, usage_date)
  ) ENGINE=InnoDB`;
