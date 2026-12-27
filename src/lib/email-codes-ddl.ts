/** Códigos de 6 dígitos por correo (db/migrations/014_codigos_correo.sql). Aparte de email-codes.ts para que schema.ts no dependa de db.ts. */
export const EMAIL_CODES_TABLE = `CREATE TABLE IF NOT EXISTS email_codes (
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
  ) ENGINE=InnoDB`;
