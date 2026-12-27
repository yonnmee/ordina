import "server-only";
import { HttpError } from "./http";

/** Envío de correos con Resend (https://resend.com/docs/api-reference/emails/send-email). Necesita RESEND_API_KEY. */
export type Email = { from: string; to: string; subject: string; html: string; text: string };

export function emailReady(): boolean {
  return !!process.env.RESEND_API_KEY?.trim();
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Lanza un error si Resend no acepta el correo. El detalle queda en los logs, sin el contenido del mensaje. */
export async function sendEmail(email: Email): Promise<void> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY?.trim()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ ...email, to: [email.to] }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[ordina] Resend respondió ${res.status}: ${detail.slice(0, 300)}`);
    throw new HttpError(502, "No se pudo enviar el correo. Intenta de nuevo en un momento.");
  }
}
