import "server-only";
import { createHmac } from "node:crypto";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "./db";
import { HttpError } from "./http";
import { sessionSecret } from "./session-token";

/**
 * Límites por cuenta o por negocio. En "login" y "discount" cuentan las contraseñas falladas; en los demás, cada uso. Ningún límite bloquea la cuenta: es una espera que pasa sola, no toca las sesiones ya
 * abiertas y, al entrar, se salta recuperando la contraseña o con Google.
 *  - pair: la misma cuenta desde el mismo origen (IP, o usuario en los descuentos).
 *  - subject: la misma cuenta desde cualquier origen; frena a quien cambia de IP.
 *  - source: el mismo origen contra muchas cuentas. Holgado: en el celular muchos clientes comparten IP.
 */
type Limit = { max: number; minutes: number };
type Kind = "login" | "discount" | "certificate" | "alert_code" | "closing_alert";

const LIMITS: Record<Kind, { pair: Limit | null; subject: Limit; source: Limit | null; message: string }> = {
  login: {
    pair: { max: 5, minutes: 15 },
    subject: { max: 20, minutes: 60 },
    source: { max: 50, minutes: 60 },
    message: "Demasiados intentos. Espera unos minutos o recupera tu contraseña con «¿Olvidaste tu contraseña?».",
  },
  discount: {
    pair: { max: 5, minutes: 15 },
    subject: { max: 20, minutes: 60 },
    source: null,
    message: "Demasiados intentos con la contraseña de admin. Espera unos minutos para autorizar el descuento.",
  },
  certificate: {
    pair: null,
    subject: { max: 10, minutes: 60 },
    source: null,
    message: "Demasiados intentos con el certificado. Espera una hora e intenta de nuevo.",
  },
  // Códigos que un negocio manda para confirmar el correo de alertas: el correo puede ser de otra persona.
  alert_code: {
    pair: null,
    subject: { max: 5, minutes: 1440 },
    source: null,
    message: "Se pidieron demasiados códigos para el correo de alertas. Intenta mañana.",
  },
  closing_alert: {
    pair: null,
    subject: { max: 10, minutes: 1440 },
    source: null,
    message: "Este negocio ya recibió el máximo de alertas de cierre por hoy.",
  },
};

const hash = (kind: Kind, part: "subject" | "source", value: string) =>
  createHmac("sha256", sessionSecret()).update(`attempt:${kind}:${part}:${value.toLowerCase()}`).digest("hex");

/**
 * Cuenta el intento ANTES de comparar la contraseña, para que varias solicitudes a la vez no se salten el límite.
 * Devuelve `succeeded`, que se llama si la contraseña era correcta. `db` no puede ser una transacción: si se deshace,
 * el intento no quedaría contado.
 */
export async function countAttempt(db: Queryable, kind: Kind, subject: string, source: string | null): Promise<{ succeeded: () => Promise<void> }> {
  const { pair, subject: bySubject, source: bySource, message } = LIMITS[kind];
  const id = crypto.randomUUID();
  const subjectHash = hash(kind, "subject", subject);
  const sourceHash = source ? hash(kind, "source", source) : null;
  await db.query(`DELETE FROM auth_attempts WHERE created_at < UTC_TIMESTAMP() - INTERVAL 1 DAY`);
  await db.query(`INSERT INTO auth_attempts (id, kind, subject_hash, source_hash, created_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())`, [
    id,
    kind,
    subjectHash,
    sourceHash,
  ]);
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS subject, SUM(source_hash = ? AND created_at > UTC_TIMESTAMP() - INTERVAL ? MINUTE) AS pair
       FROM auth_attempts WHERE kind = ? AND subject_hash = ? AND created_at > UTC_TIMESTAMP() - INTERVAL ? MINUTE`,
    [sourceHash, pair?.minutes ?? 0, kind, subjectHash, bySubject.minutes],
  );
  let blocked = num(rows[0]?.subject) > bySubject.max || (!!pair && num(rows[0]?.pair) > pair.max);
  if (!blocked && bySource && sourceHash) {
    const [all] = await db.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS n FROM auth_attempts WHERE kind = ? AND source_hash = ? AND created_at > UTC_TIMESTAMP() - INTERVAL ? MINUTE`,
      [kind, sourceHash, bySource.minutes],
    );
    blocked = num(all[0]?.n) > bySource.max;
  }
  if (blocked) {
    // El intento rechazado no cuenta: insistir no alarga la espera.
    await db.query(`DELETE FROM auth_attempts WHERE id = ?`, [id]);
    throw new HttpError(429, message);
  }
  return {
    succeeded: async () => {
      await db.query(`DELETE FROM auth_attempts WHERE id = ? OR (kind = ? AND subject_hash = ? AND source_hash = ?)`, [id, kind, subjectHash, sourceHash]);
    },
  };
}

/** Quita la espera de una cuenta: quien confirma el correo con un código demuestra que es suya. */
export async function clearAttempts(db: Queryable, kind: Kind, subject: string): Promise<void> {
  await db.query(`DELETE FROM auth_attempts WHERE kind = ? AND subject_hash = ?`, [kind, hash(kind, "subject", subject)]);
}
