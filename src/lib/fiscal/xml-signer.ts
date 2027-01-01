// Certificado .p12 y firma XML (XMLDSig enveloped, RSA-SHA256, C14N) como la pide la DGII.
import { createHash, createPrivateKey, X509Certificate } from "node:crypto";
import { DOMParser } from "@xmldom/xmldom";
import forge from "node-forge";
import { SignedXml } from "xml-crypto";

/**
 * El archivo dice cuántas vueltas cuesta abrirlo, y se abre en el hilo que atiende a todos los negocios. Un certificado
 * normal usa entre 1,024 y 10,000 por parte; forge además no deja que todas sus partes sumen más de 10 veces este máximo.
 */
(forge.pki as unknown as { pbe: { maxIterations: number } }).pbe.maxIterations = 20_000; // falta en @types/node-forge

export type SigningCredentials = { key: string; cert: string };
export type CertificateInfo = SigningCredentials & { subject: string; serial_number: string; valid_from: Date; valid_to: Date };

/** Abre un .p12/.pfx y devuelve la llave privada con SU certificado (el archivo suele traer también los de la autoridad). */
export function openPkcs12(file: Buffer, password: string): CertificateInfo {
  let p12: forge.pkcs12.Pkcs12Pfx;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(file.toString("binary")), password);
  } catch (error) {
    if (/iteration count/.test((error as Error).message)) {
      throw new Error("Este certificado usa un cifrado más pesado del que Ordina admite. Expórtalo de nuevo desde Windows o pide otra copia a tu entidad certificadora.");
    }
    throw new Error("No se pudo abrir el certificado. Revisa que sea un archivo .p12 y que la contraseña sea correcta.");
  }
  const { pkcs8ShroudedKeyBag, keyBag, certBag } = forge.pki.oids;
  const bags = (type: string) => p12.getBags({ bagType: type })[type] ?? [];
  const privateKey = [...bags(pkcs8ShroudedKeyBag), ...bags(keyBag)].find((b) => b.key)?.key as forge.pki.rsa.PrivateKey | undefined;
  if (!privateKey) throw new Error("El certificado no trae la llave privada.");
  const key = forge.pki.privateKeyToPem(privateKey);
  const owned = createPrivateKey(key);
  const cert = bags(certBag)
    .flatMap((b) => (b.cert ? [forge.pki.certificateToPem(b.cert)] : []))
    .find((pem) => new X509Certificate(pem).checkPrivateKey(owned));
  if (!cert) throw new Error("El archivo no trae el certificado de esa llave privada.");
  const x509 = new X509Certificate(cert);
  return {
    key,
    cert,
    subject: x509.subject.split("\n").reverse().join(", ").slice(0, 255),
    serial_number: x509.serialNumber.slice(0, 80),
    valid_from: new Date(x509.validFrom),
    valid_to: new Date(x509.validTo),
  };
}

const RSA_SHA256 = "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256";
const SHA256 = "http://www.w3.org/2001/04/xmlenc#sha256";
const C14N = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";
const ENVELOPED = "http://www.w3.org/2000/09/xmldsig#enveloped-signature";

/** Quita los espacios entre etiquetas: la DGII no los conserva y la firma dejaría de cuadrar. */
const compact = (xml: string) => xml.replace(/^\uFEFF/, "").replace(/>\s+</g, "><").trim();

/** Firma el documento completo y agrega <Signature> al final del elemento raíz. */
export function signXml(xml: string, credentials: SigningCredentials): string {
  const signer = new SignedXml({
    privateKey: credentials.key,
    publicCert: credentials.cert,
    signatureAlgorithm: RSA_SHA256,
    canonicalizationAlgorithm: C14N,
  });
  signer.addReference({ xpath: "/*", transforms: [ENVELOPED], digestAlgorithm: SHA256, uri: "", isEmptyUri: true });
  signer.computeSignature(compact(xml));
  return signer.getSignedXml();
}

/** Código de seguridad: los 6 primeros caracteres de SignatureValue. Va debajo del QR y en el RFCE. */
export function securityCode(signedXml: string): string {
  const value = /<SignatureValue[^>]*>([^<]+)<\/SignatureValue>/.exec(signedXml)?.[1].replace(/\s+/g, "");
  if (!value || value.length < 6) throw new Error("El XML no está firmado.");
  return value.slice(0, 6);
}

export function parseXml(xml: string): Document {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("El XML no puede traer DOCTYPE.");
  let problem = false;
  const fail = () => {
    problem = true;
  };
  const doc = new DOMParser({ errorHandler: { warning: () => {}, error: fail, fatalError: fail } }).parseFromString(xml, "text/xml");
  if (problem || !doc?.documentElement) throw new Error("El archivo no es un XML válido.");
  return doc;
}

/**
 * ¿La firma cubre TODO el documento y nadie lo cambió después de firmar? Usa el certificado que viene en el XML:
 * no comprueba que lo haya emitido una entidad autorizada por INDOTEL.
 */
export function hasValidSignature(xml: string): boolean {
  try {
    const signatures = parseXml(xml).getElementsByTagNameNS("http://www.w3.org/2000/09/xmldsig#", "Signature");
    if (signatures.length !== 1) return false;
    const verifier = new SignedXml({ getCertFromKeyInfo: SignedXml.getCertFromKeyInfo });
    verifier.loadSignature(signatures[0] as unknown as Node);
    const references = verifier.getReferences();
    if (references.length !== 1 || (references[0].uri ?? "") !== "") return false;
    return verifier.checkSignature(xml);
  } catch {
    return false;
  }
}

export const sha256Hex = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
