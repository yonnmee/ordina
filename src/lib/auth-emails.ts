import "server-only";
import { after } from "next/server";
import { emailReady, sendEmail } from "./email";
import { HttpError, logServerError } from "./http";

/** Correos de acceso: códigos de 6 dígitos y avisos de seguridad de la cuenta. */

export const CODE_MINUTES = 10;

const isDevelopment = () => process.env.NODE_ENV === "development";

/** En producción hace falta Resend. En desarrollo, sin RESEND_API_KEY, el correo se escribe en la consola del servidor. */
export function requireAuthEmail(): void {
  if (!emailReady() && !isDevelopment()) {
    console.error("[ordina] Falta RESEND_API_KEY: no se pueden enviar los códigos de registro ni de recuperación.");
    throw new HttpError(503, "El envío de códigos por correo no está disponible en este momento.");
  }
}

function sender(): string {
  return process.env.AUTH_FROM_EMAIL?.trim() || process.env.ALERT_FROM_EMAIL?.trim() || "Ordina <onboarding@resend.dev>";
}

// Los textos no llevan nada escrito por quien hace la solicitud (ni su nombre): el correo podría llegarle a otra persona.
async function deliver(to: string, subject: string, title: string, paragraphs: string[], code?: string): Promise<void> {
  const text = [title, ...(code ? [code] : []), ...paragraphs].join("\n\n");
  if (!emailReady()) {
    requireAuthEmail();
    console.info(`[ordina] Correo de desarrollo (sin RESEND_API_KEY) para ${to}\n${subject}\n\n${text}\n`);
    return;
  }
  const html = `<div style="font-family:'Segoe UI',Arial,sans-serif;color:#082347;max-width:480px">
<h2 style="margin:0 0 16px;font-size:20px">${title}</h2>
${code ? `<p style="margin:0 0 16px;padding:16px;border-radius:12px;background:#EAF4FF;text-align:center;font-size:32px;font-weight:700;letter-spacing:8px">${code}</p>` : ""}
${paragraphs.map((p) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#38577E">${p}</p>`).join("\n")}
</div>`;
  await sendEmail({ from: sender(), to, subject, html, text });
}

export function sendRegisterCode(to: string, code: string): Promise<void> {
  return deliver(to, `${code} es tu código de Ordina`, "Confirma tu correo", [
    `Escribe este código en Ordina para terminar de registrar tu negocio. Vence en ${CODE_MINUTES} minutos.`,
    "No lo compartas con nadie. Si no fuiste tú, ignora este correo: no se creará ninguna cuenta.",
  ], code);
}

export function sendResetCode(to: string, code: string): Promise<void> {
  return deliver(to, `${code} es tu código para cambiar la contraseña`, "Recupera tu contraseña", [
    `Escribe este código en Ordina para crear una contraseña nueva. Vence en ${CODE_MINUTES} minutos.`,
    "No lo compartas con nadie. Si no fuiste tú, ignora este correo: tu contraseña no cambia.",
  ], code);
}

/** Código para entrar desde un dispositivo que Ordina no conoce. Sale después de escribir bien la contraseña. */
export function sendLoginCode(to: string, code: string): Promise<void> {
  return deliver(to, `${code} es tu código para entrar a Ordina`, "Confirma que eres tú", [
    `Se escribió la contraseña de tu cuenta en un dispositivo que Ordina no conoce. Escribe este código para entrar. Vence en ${CODE_MINUTES} minutos.`,
    "Si no fuiste tú, no compartas el código y cambia tu contraseña con «¿Olvidaste tu contraseña?». Sin el código, nadie entra.",
  ], code);
}

/** Confirma el correo que recibirá las alertas de cierre. No nombra al negocio: el correo podría ser de otra persona. */
export function sendAlertEmailCode(to: string, code: string): Promise<void> {
  return deliver(to, `${code} es tu código para recibir alertas de Ordina`, "Confirma este correo", [
    `Un negocio que usa Ordina quiere enviar aquí sus alertas de cierre de caja. Si es el tuyo, escribe este código en Ajustes. Vence en ${CODE_MINUTES} minutos.`,
    "Si no sabes de qué se trata, ignora este correo: no recibirás nada más.",
  ], code);
}

/** Alguien intentó registrarse con un correo que ya tiene cuenta. En pantalla no se dice; solo lo sabe el dueño del correo. */
export function sendAlreadyRegistered(to: string): Promise<void> {
  return deliver(to, "Ya tienes una cuenta en Ordina", "Ya tienes una cuenta", [
    "Alguien intentó registrar un negocio con este correo, que ya tiene una cuenta en Ordina.",
    "Si fuiste tú, inicia sesión. Si no recuerdas la contraseña, usa «¿Olvidaste tu contraseña?» en esa misma pantalla.",
    "Si no fuiste tú, no tienes que hacer nada.",
  ]);
}

/** Avisos: salen después de responder y, si fallan, solo queda en los logs. */
function notify(name: string, send: () => Promise<void>): void {
  after(() => send().catch((error) => logServerError(`correo: ${name}`, error)));
}

export function notifyPasswordChanged(to: string): void {
  notify("contraseña cambiada", () =>
    deliver(to, "Tu contraseña de Ordina cambió", "Tu contraseña cambió", [
      "La contraseña de tu cuenta se acaba de cambiar y se cerraron las sesiones que estaban abiertas.",
      "Si no fuiste tú, entra a Ordina, usa «¿Olvidaste tu contraseña?» y cambia también la contraseña de tu correo.",
    ]),
  );
}

/** Aviso de entrada desde un dispositivo nuevo. `device` sale de device-label.ts (palabras fijas, nada del navegador). */
export function notifyNewDevice(to: string, device: string): void {
  const when = new Intl.DateTimeFormat("es-DO", { dateStyle: "long", timeStyle: "short", timeZone: "America/Santo_Domingo" }).format(new Date());
  notify("dispositivo nuevo", () =>
    deliver(to, "Entraron a tu cuenta de Ordina desde un dispositivo nuevo", "Dispositivo nuevo", [
      `Dispositivo: ${device}. Fecha: ${when} (hora de República Dominicana).`,
      "Si fuiste tú, no tienes que hacer nada.",
      "Si no fuiste tú, entra a Ordina, ve a Ajustes → Seguridad de tu cuenta y pulsa «Cerrar todas las sesiones». Después cambia tu contraseña con «¿Olvidaste tu contraseña?».",
    ]),
  );
}

export function notifyGoogleConnected(to: string): void {
  notify("Google conectado", () =>
    deliver(to, "Conectaste Google a tu cuenta de Ordina", "Google conectado", [
      "Desde ahora puedes entrar a Ordina con «Continuar con Google» usando este correo. Tu contraseña sigue funcionando.",
      "Si no fuiste tú, cambia la contraseña de tu cuenta de Google y la de Ordina.",
    ]),
  );
}
