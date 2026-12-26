import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { RowDataPacket } from "mysql2/promise";
import { num, type Queryable } from "../db";
import { HttpError, text } from "../http";
import { schemaFeatures } from "../schema";
import { businessDateToday } from "../time";
import { ecfPhone } from "./ecfXmlBuilder";
import { parseTaxId } from "./tax-id";
import { DGII_ENVIRONMENTS, type DgiiEnvironment, FISCAL_MODES, type FiscalMode } from "./types";
import { openPkcs12, type SigningCredentials } from "./xml-signer";

export type ContingencySource = "CONNECTION" | "CERTIFICATE" | "MANUAL";
export type FiscalProfile = {
  business_id: string;
  fiscal_mode: FiscalMode;
  /** true = cada venta sale con comprobante; false = solo cuando se pide en VENTA. */
  auto_issue: boolean;
  rnc: string;
  legal_name: string;
  trade_name: string | null;
  fiscal_address: string;
  municipality_code: string | null;
  province_code: string | null;
  phone: string | null;
  email: string | null;
  economic_activity: string | null;
  dgii_environment: DgiiEnvironment;
  contingency_policy: "SERIE_B" | "OFFLINE_ECF";
  contingency_source: ContingencySource | null;
  contingency_since: string | null;
  contingency_reason: string | null;
};

/** Datos fiscales del negocio; null si no ha activado la facturación fiscal. */
export async function getProfile(db: Queryable, businessId: string, { forUpdate = false } = {}): Promise<FiscalProfile | null> {
  if (!schemaFeatures().fiscal) return null;
  const [rows] = await db.query<RowDataPacket[]>(`SELECT * FROM fiscal_profiles WHERE business_id = ?${forUpdate ? " FOR UPDATE" : ""}`, [businessId]);
  const r = rows[0];
  if (!r) return null;
  return {
    business_id: r.business_id,
    fiscal_mode: r.fiscal_mode,
    auto_issue: !!r.auto_issue,
    rnc: r.rnc,
    legal_name: r.legal_name,
    trade_name: r.trade_name ?? null,
    fiscal_address: r.fiscal_address,
    municipality_code: r.municipality_code ?? null,
    province_code: r.province_code ?? null,
    phone: r.phone ?? null,
    email: r.email ?? null,
    economic_activity: r.economic_activity ?? null,
    dgii_environment: r.dgii_environment,
    contingency_policy: r.contingency_policy,
    contingency_source: r.contingency_source ?? null,
    contingency_since: r.contingency_since instanceof Date ? r.contingency_since.toISOString() : null,
    contingency_reason: r.contingency_reason ?? null,
  };
}

export async function requireProfile(db: Queryable, businessId: string, options: { forUpdate?: boolean } = {}): Promise<FiscalProfile> {
  if (!schemaFeatures().fiscal) throw new HttpError(409, "La facturación fiscal todavía no está activa en la base de datos (falta la migración 012).");
  const profile = await getProfile(db, businessId, options);
  if (!profile) throw new HttpError(409, "Primero completa los datos fiscales del negocio en Impuestos → Configuración.");
  return profile;
}

/** Valida y guarda los datos fiscales. Pasar a modo electrónico exige un certificado vigente. */
export async function saveProfile(conn: Queryable, businessId: string, body: Record<string, unknown>): Promise<void> {
  if (!schemaFeatures().fiscal) throw new HttpError(409, "La facturación fiscal todavía no está activa en la base de datos (falta la migración 012).");
  const current = await getProfile(conn, businessId, { forUpdate: true });
  const taxId = parseTaxId(text(body.rnc, "el RNC del negocio", { max: 20 })!);
  if (!taxId) throw new HttpError(400, "El RNC o la cédula del negocio no es válido: revisa los dígitos.");
  const mode = body.fiscal_mode as FiscalMode;
  if (!FISCAL_MODES.includes(mode)) throw new HttpError(400, "Elige el modo: tradicional o electrónico.");
  const environment = body.dgii_environment as DgiiEnvironment;
  if (!DGII_ENVIRONMENTS.includes(environment)) throw new HttpError(400, "Ambiente de la DGII no válido.");
  const policy = body.contingency_policy;
  if (policy !== "SERIE_B" && policy !== "OFFLINE_ECF") throw new HttpError(400, "Elige qué hacer cuando no hay conexión con la DGII.");
  const territory = (value: unknown, field: string) => {
    const code = text(value, field, { max: 6, required: false });
    if (code && !/^\d{6}$/.test(code)) throw new HttpError(400, `${field} debe tener 6 dígitos, según la tabla de la DGII.`);
    return code;
  };
  const phoneText = text(body.phone, "el teléfono", { max: 20, required: false });
  const phone = ecfPhone(phoneText);
  if (phoneText && !phone) throw new HttpError(400, "El teléfono debe tener 10 dígitos.");
  if (current && current.rnc !== taxId.id) {
    const [used] = await conn.query<RowDataPacket[]>(`SELECT 1 FROM fiscal_receipts WHERE business_id = ? LIMIT 1`, [businessId]);
    if (used.length > 0) throw new HttpError(409, "No puedes cambiar el RNC: ya hay comprobantes emitidos con el actual.");
  }
  if (mode === "ELECTRONIC" && !(await getCertificate(conn, businessId))) {
    throw new HttpError(409, "Para usar el modo electrónico, primero sube un certificado digital vigente.");
  }
  const values = {
    fiscal_mode: mode,
    auto_issue: body.auto_issue === true,
    rnc: taxId.id,
    legal_name: text(body.legal_name, "la razón social", { max: 150 }),
    trade_name: text(body.trade_name, "el nombre comercial", { max: 150, required: false }),
    fiscal_address: text(body.fiscal_address, "la dirección fiscal", { max: 100 }),
    municipality_code: territory(body.municipality_code, "El código de municipio"),
    province_code: territory(body.province_code, "El código de provincia"),
    phone,
    email: text(body.email, "el correo", { max: 80, required: false }),
    economic_activity: text(body.economic_activity, "la actividad económica", { max: 100, required: false }),
    dgii_environment: environment,
    contingency_policy: policy,
  };
  if (values.auto_issue) {
    const [ready] = await conn.query<RowDataPacket[]>(
      `SELECT 1 FROM ncf_sequences WHERE business_id = ? AND series = ? AND doc_type = ? AND dgii_environment = ? AND is_active
          AND next_number <= range_to AND (expires_on IS NULL OR expires_on >= ?) LIMIT 1`,
      mode === "ELECTRONIC"
        ? [businessId, "E", "32", environment, businessDateToday()]
        : [businessId, "B", "02", "", businessDateToday()],
    );
    if (ready.length === 0) {
      throw new HttpError(409, "Antes de dar comprobante en todas las ventas, carga una secuencia de Factura de Consumo para este modo.");
    }
  }
  const names = Object.keys(values);
  await conn.query(
    `INSERT INTO fiscal_profiles (business_id, ${names.join(", ")}) VALUES (?, ${names.map(() => "?").join(", ")})
     ON DUPLICATE KEY UPDATE ${names.map((n) => `${n} = VALUES(${n})`).join(", ")}`,
    [businessId, ...Object.values(values)],
  );
}

// ---------- Contingencia ----------

export async function startContingency(db: Queryable, businessId: string, source: ContingencySource, reason: string): Promise<void> {
  // La que ya está activa manda: un corte de conexión no tapa una contingencia puesta a mano.
  await db.query(
    `UPDATE fiscal_profiles SET contingency_source = ?, contingency_since = UTC_TIMESTAMP(), contingency_reason = ?, last_probe_at = UTC_TIMESTAMP()
      WHERE business_id = ? AND contingency_source IS NULL`,
    [source, reason.slice(0, 255), businessId],
  );
}

export async function endContingency(db: Queryable, businessId: string): Promise<void> {
  await db.query(
    `UPDATE fiscal_profiles SET contingency_source = NULL, contingency_since = NULL, contingency_reason = NULL WHERE business_id = ?`,
    [businessId],
  );
}

// ---------- Certificado digital ----------

export type CertificateSummary = { id: string; subject: string; serial_number: string; valid_from: string; valid_to: string; is_valid: boolean; days_left: number };
export type Certificate = CertificateSummary & { credentials: SigningCredentials };

/** Llave AES-256 a partir de FISCAL_ENCRYPTION_KEY. El certificado nunca se guarda sin cifrar ni se guarda su contraseña. */
function encryptionKey(): Buffer {
  const secret = process.env.FISCAL_ENCRYPTION_KEY ?? "";
  if (secret.length < 32) {
    throw new HttpError(503, "Falta FISCAL_ENCRYPTION_KEY (32 caracteres o más) en las variables de entorno. Sin ella no se puede guardar ni usar el certificado.");
  }
  return createHash("sha256").update(secret).digest();
}

function encrypt(plain: string, businessId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv).setAAD(Buffer.from(businessId));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(".");
}

function decrypt(stored: string, businessId: string): string {
  const [, iv, tag, data] = stored.split(".");
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64"))
      .setAAD(Buffer.from(businessId))
      .setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(503, "No se pudo leer el certificado: FISCAL_ENCRYPTION_KEY cambió. Vuelve a subir el archivo .p12.");
  }
}

function summary(r: RowDataPacket): CertificateSummary {
  const now = Date.now();
  const to = (r.valid_to as Date).getTime();
  return {
    id: r.id,
    subject: r.subject,
    serial_number: r.serial_number,
    valid_from: (r.valid_from as Date).toISOString(),
    valid_to: (r.valid_to as Date).toISOString(),
    is_valid: (r.valid_from as Date).getTime() <= now && now < to,
    days_left: Math.floor((to - now) / 86_400_000),
  };
}

/** El certificado activo, vigente o no, sin la llave: para mostrarlo. */
export async function getCertificateSummary(db: Queryable, businessId: string): Promise<CertificateSummary | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT id, subject, serial_number, valid_from, valid_to FROM fiscal_certificates
      WHERE business_id = ? AND is_active ORDER BY valid_to DESC LIMIT 1`,
    [businessId],
  );
  return rows[0] ? summary(rows[0]) : null;
}

/** El certificado activo y vigente, listo para firmar; null si no hay o ya venció. */
export async function getCertificate(db: Queryable, businessId: string): Promise<Certificate | null> {
  const [rows] = await db.query<RowDataPacket[]>(
    `SELECT * FROM fiscal_certificates
      WHERE business_id = ? AND is_active AND valid_from <= UTC_TIMESTAMP() AND valid_to > UTC_TIMESTAMP() ORDER BY valid_to DESC LIMIT 1`,
    [businessId],
  );
  const r = rows[0];
  return r ? { ...summary(r), credentials: JSON.parse(decrypt(r.encrypted_bundle, businessId)) as SigningCredentials } : null;
}

export async function saveCertificate(conn: Queryable, businessId: string, file: Buffer, password: string): Promise<void> {
  encryptionKey();
  let info;
  try {
    info = openPkcs12(file, password);
  } catch (error) {
    throw new HttpError(400, (error as Error).message);
  }
  if (info.valid_to.getTime() <= Date.now()) throw new HttpError(400, "Este certificado ya venció. Pide uno vigente a tu entidad certificadora.");
  await conn.query(`UPDATE fiscal_certificates SET is_active = FALSE WHERE business_id = ? AND is_active`, [businessId]);
  await conn.query(
    `INSERT INTO fiscal_certificates (id, business_id, subject, serial_number, valid_from, valid_to, encrypted_bundle) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      businessId,
      info.subject,
      info.serial_number,
      info.valid_from,
      info.valid_to,
      encrypt(JSON.stringify({ key: info.key, cert: info.cert } satisfies SigningCredentials), businessId),
    ],
  );
}

export const isTestEnvironment = (profile: Pick<FiscalProfile, "dgii_environment">) => profile.dgii_environment !== "Prod";

export async function countRows(db: Queryable, sql: string, params: unknown[]): Promise<number> {
  const [rows] = await db.query<RowDataPacket[]>(sql, params);
  return num(rows[0]?.n);
}
