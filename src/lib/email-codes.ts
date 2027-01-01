import "server-only";
import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { after } from "next/server";
import { CODE_MINUTES, requireAuthEmail, sendAlertEmailCode, sendAlreadyRegistered, sendLoginCode, sendRegisterCode, sendResetCode } from "./auth-emails";
import { getDb, num, type Queryable } from "./db";
import { HttpError, logServerError } from "./http";
import { clientIp } from "./request-info";
import { sessionSecret } from "./session-token";

/**
 * Códigos de 6 dígitos por correo. Reglas:
 *  - El código solo sirve junto con el id que recibió quien lo pidió: nadie más puede gastar sus intentos.
 *  - 10 minutos, 5 intentos y un solo uso. En la base solo queda un HMAC del código.
 *  - La respuesta es la misma exista o no la cuenta. Cuando no corresponde un código se guarda uno que nunca coincide.
 *  - El correo sale siempre a la dirección guardada en users, no a la que se escribió: la base compara sin acentos,
 *    así que "josé@…" encuentra la cuenta de "jose@…" y el código no puede irse al buzón de otra persona.
 */
export type CodePurpose = "register" | "reset" | "alert" | "login";

/** Entrada a la espera del código: la contraseña ya se comprobó; el código solo sirve para esta cuenta. */
export type PendingLogin = { userId: string };

/** Correo de alertas a la espera del código: solo lo puede confirmar el negocio que lo pidió. */
export type PendingAlertEmail = { businessId: string };

/** Registro a la espera del código. La contraseña ya va con scrypt; con Google no hay contraseña y va google_sub. */
export type PendingRegistration = { fullName: string; businessName: string; currencySymbol: string; passwordHash: string | null; googleSub?: string };

const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;
/** Un poco menos en el servidor, para no rechazar a quien pide otro justo al llegar a cero el contador. */
const COOLDOWN_SECONDS = RESEND_SECONDS - 5;
const MAX_PER_EMAIL_HOUR = 5;
const MAX_PER_EMAIL_DAY = 10;
// Holgado: en el celular muchos clientes salen a internet por la misma IP.
const MAX_PER_IP_HOUR = 20;

const hmac = (value: string) => createHmac("sha256", sessionSecret()).update(value).digest("hex");
const hashCode = (id: string, code: string) => hmac(`email-code:${id}:${code}`);

export type IssuedCode = { verification_id: string; resend_seconds: number; expires_minutes: number };

export async function issueCode(
  request: Request,
  input: { purpose: "register"; email: string; registration: PendingRegistration } | { purpose: "reset"; email: string } | { purpose: "alert"; email: string; alert: PendingAlertEmail } | { purpose: "login"; email: string; login: PendingLogin },
): Promise<IssuedCode> {
  requireAuthEmail();
  const db = await getDb();
  const [users] = await db.query<RowDataPacket[]>(`SELECT email FROM users WHERE email = ? LIMIT 1`, [input.email]);
  const account = users[0] ? String(users[0].email) : null;
  // alert y login reciben el correo ya guardado (login: el de la cuenta que acaba de escribir bien su contraseña).
  const direct = input.purpose === "alert" || input.purpose === "login";
  const to = direct ? input.email : (account ?? input.email);
  const valid = direct || (input.purpose === "register" ? !account : !!account);

  const id = crypto.randomUUID();
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const ip = clientIp(request);
  const ipHash = ip ? hmac(`ip:${ip}`) : null;
  await db.query(`DELETE FROM email_codes WHERE created_at < UTC_TIMESTAMP() - INTERVAL 2 DAY`);
  await db.query(
    `INSERT INTO email_codes (id, purpose, email, code_hash, payload_json, ip_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP() + INTERVAL ? MINUTE, UTC_TIMESTAMP())`,
    [
      id,
      input.purpose,
      to,
      valid ? hashCode(id, code) : randomBytes(32).toString("hex"),
      input.purpose === "register" ? JSON.stringify(input.registration) : input.purpose === "alert" ? JSON.stringify(input.alert) : input.purpose === "login" ? JSON.stringify(input.login) : null,
      ipHash,
      CODE_MINUTES,
    ],
  );
  const discard = () => db.query(`DELETE FROM email_codes WHERE id = ?`, [id]);
  try {
    await enforceLimits(db, input.purpose, to, ipHash);
    if (input.purpose === "register") {
      await (valid ? sendRegisterCode(to, code) : sendAlreadyRegistered(to));
    } else if (input.purpose === "alert") {
      await sendAlertEmailCode(to, code);
    } else if (input.purpose === "login") {
      await sendLoginCode(to, code);
    } else if (valid) {
      // Después de responder: si se esperara al envío, la demora diría qué correos tienen cuenta.
      after(() => sendResetCode(to, code).catch((error) => logServerError("correo de recuperación", error)));
    }
  } catch (error) {
    await discard().catch(() => {});
    if (error instanceof HttpError) throw error;
    logServerError("envío del código", error);
    throw new HttpError(502, "No se pudo enviar el correo. Intenta de nuevo en un momento.");
  }
  return { verification_id: id, resend_seconds: RESEND_SECONDS, expires_minutes: CODE_MINUTES };
}

/** Cuenta con la fila nueva ya guardada, para que varias solicitudes a la vez no se salten el límite. */
async function enforceLimits(db: Queryable, purpose: CodePurpose, email: string, ipHash: string | null): Promise<void> {
  const [byEmail] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS day,
            SUM(created_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR) AS hour,
            SUM(purpose = ? AND created_at > UTC_TIMESTAMP() - INTERVAL ? SECOND) AS recent
       FROM email_codes WHERE email = ? AND (purpose = 'alert') = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 1 DAY`,
    // Aparte: que otro negocio pida códigos de alertas para un correo no puede dejar a su dueño sin recuperar la contraseña.
    [purpose, COOLDOWN_SECONDS, email, purpose === "alert"],
  );
  const counts = byEmail[0];
  if (num(counts?.recent) > 1) throw new HttpError(429, "Espera un minuto antes de pedir otro código.");
  if (num(counts?.hour) > MAX_PER_EMAIL_HOUR || num(counts?.day) > MAX_PER_EMAIL_DAY) {
    throw new HttpError(429, "Se pidieron demasiados códigos para este correo. Intenta más tarde.");
  }
  if (!ipHash) return;
  const [byIp] = await db.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS n FROM email_codes WHERE ip_hash = ? AND created_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR`,
    [ipHash],
  );
  if (num(byIp[0]?.n) > MAX_PER_IP_HOUR) throw new HttpError(429, "Se pidieron demasiados códigos desde esta conexión. Intenta más tarde.");
}

const EXPIRED = "El código venció o ya no sirve. Pide uno nuevo.";
const isId = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f-]{36}$/.test(value);

/** Vuelve a enviar: crea un código nuevo con los mismos datos y anula el anterior. */
export async function resendCode(request: Request, verificationId: unknown): Promise<IssuedCode> {
  if (!isId(verificationId)) throw new HttpError(400, EXPIRED);
  const db = await getDb();
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT purpose, email, payload_json FROM email_codes
      WHERE id = ? AND purpose IN ('register', 'reset', 'login') AND used_at IS NULL AND created_at > UTC_TIMESTAMP() - INTERVAL 1 HOUR`,
    [verificationId],
  );
  const row = rows[0];
  if (!row) throw new HttpError(410, "Pasó mucho tiempo. Empieza de nuevo.");
  const issued = await issueCode(
    request,
    row.purpose === "register"
      ? { purpose: "register", email: row.email, registration: JSON.parse(row.payload_json) as PendingRegistration }
      : row.purpose === "login"
        ? { purpose: "login", email: row.email, login: JSON.parse(row.payload_json) as PendingLogin }
        : { purpose: "reset", email: row.email },
  );
  await db.query(`UPDATE email_codes SET used_at = UTC_TIMESTAMP(), payload_json = NULL WHERE id = ?`, [verificationId]);
  return issued;
}

/** Comprueba el código y gasta un intento. Si es correcto falta llamar a redeemCode dentro de la transacción que lo aprovecha. */
export async function checkCode(
  purpose: CodePurpose,
  verificationId: unknown,
  code: unknown,
): Promise<{ id: string; email: string; registration: PendingRegistration | null; alert: PendingAlertEmail | null; login: PendingLogin | null }> {
  if (!isId(verificationId)) throw new HttpError(400, EXPIRED);
  const digits = typeof code === "string" ? code.replace(/\s/g, "") : "";
  if (!/^\d{6}$/.test(digits)) throw new HttpError(400, "Escribe los 6 dígitos del código.");
  const db = await getDb();
  // El intento se gasta antes de comparar y en una sola sentencia: probar en paralelo no da intentos de más.
  const [claimed] = await db.query<ResultSetHeader>(
    `UPDATE email_codes SET attempts = attempts + 1
      WHERE id = ? AND purpose = ? AND used_at IS NULL AND attempts < ? AND expires_at > UTC_TIMESTAMP()`,
    [verificationId, purpose, MAX_ATTEMPTS],
  );
  if (claimed.affectedRows !== 1) throw new HttpError(410, EXPIRED);
  const [rows] = await db.query<RowDataPacket[]>(`SELECT email, code_hash, attempts, payload_json FROM email_codes WHERE id = ?`, [verificationId]);
  const row = rows[0];
  if (!row) throw new HttpError(410, EXPIRED);
  if (!timingSafeEqual(Buffer.from(String(row.code_hash)), Buffer.from(hashCode(verificationId, digits)))) {
    const left = Math.max(0, MAX_ATTEMPTS - Number(row.attempts));
    throw new HttpError(400, left === 0 ? "Código incorrecto. Pide uno nuevo." : `Código incorrecto. Te ${left === 1 ? "queda 1 intento" : `quedan ${left} intentos`}.`);
  }
  return {
    id: verificationId,
    email: String(row.email),
    registration: purpose === "register" && row.payload_json ? (JSON.parse(String(row.payload_json)) as PendingRegistration) : null,
    alert: purpose === "alert" && row.payload_json ? (JSON.parse(String(row.payload_json)) as PendingAlertEmail) : null,
    login: purpose === "login" && row.payload_json ? (JSON.parse(String(row.payload_json)) as PendingLogin) : null,
  };
}

/** Marca el código como usado. Si otra solicitud ya lo usó, corta la transacción. */
export async function redeemCode(conn: Queryable, id: string): Promise<void> {
  const [res] = await conn.query<ResultSetHeader>(
    `UPDATE email_codes SET used_at = UTC_TIMESTAMP(), payload_json = NULL WHERE id = ? AND used_at IS NULL`,
    [id],
  );
  if (res.affectedRows !== 1) throw new HttpError(410, EXPIRED);
}
