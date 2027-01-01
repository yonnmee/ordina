import "server-only";
import { getBusiness } from "./accounts";
import { countAttempt } from "./attempts";
import { getDb } from "./db";
import { emailReady, escapeHtml, sendEmail } from "./email";
import { logServerError } from "./http";
import { formatRD } from "./money";
import { alertRecipient } from "./settings";
import type { ShiftClosing } from "./types";

/** Descuadre a partir del cual se avisa por correo: más de 100.00 en la moneda del negocio (faltante o sobrante). */
export const CLOSING_ALERT_THRESHOLD_CENTS = 10_000;

export function needsClosingAlert(differenceCents: number): boolean {
  return Math.abs(differenceCents) > CLOSING_ALERT_THRESHOLD_CENTS;
}

/**
 * Alerta silenciosa: si el cierre tiene un descuadre mayor a 100.00, envía un correo al admin DE ESE NEGOCIO
 * (el correo se guarda en AJUSTES). Usa Resend con RESEND_API_KEY y ALERT_FROM_EMAIL.
 * Máximo 10 por día y negocio (attempts.ts).
 * Nunca lanza errores: si algo falla, solo queda anotado en los logs y el cierre ya está guardado.
 */
export async function sendClosingAlert(businessId: string, closing: ShiftClosing, businessDate: string): Promise<void> {
  try {
    if (!needsClosingAlert(closing.difference_cents)) return;
    const from = process.env.ALERT_FROM_EMAIL || "Ordina <onboarding@resend.dev>";
    if (!emailReady()) {
      console.warn("[ordina] Alerta de cierre sin enviar: falta RESEND_API_KEY.");
      return;
    }
    const db = await getDb();
    const business = await getBusiness(db, businessId);
    if (!business) return;
    const symbol = business.currency_symbol;
    const to = (await alertRecipient(db, businessId))?.email;
    if (!to) {
      console.warn("[ordina] Alerta de cierre sin enviar: no hay correo del admin en AJUSTES.");
      return;
    }

    await countAttempt(db, "closing_alert", businessId, null);

    const diff = closing.difference_cents;
    const kind = diff < 0 ? "Faltante" : "Sobrante";
    const amount = formatRD(Math.abs(diff), symbol);
    const rows: [string, string][] = [
      ["Fecha del turno", businessDate],
      ["Cerró", closing.closed_by],
      ["Efectivo esperado", formatRD(closing.expected_cash_cents, symbol)],
      ["Efectivo contado", formatRD(closing.counted_cash_cents, symbol)],
      [kind, amount],
    ];
    if (closing.closing_note) rows.push(["Nota", closing.closing_note]);

    const html = `<div style="font-family:system-ui,sans-serif;color:#000">
<h2 style="margin:0 0 12px">Cierre con descuadre: ${kind.toLowerCase()} de ${escapeHtml(amount)}</h2>
<table cellpadding="6" style="border-collapse:collapse">${rows
      .map(([k, v]) => `<tr><td style="color:#64748B">${escapeHtml(k)}</td><td><b>${escapeHtml(v)}</b></td></tr>`)
      .join("")}</table>
<p style="margin:20px 0 0;padding-top:12px;border-top:1px solid #E2E8F0;font-size:13px;line-height:1.5;color:#64748B"><b style="color:#000">Ordina</b><br>Punto de venta para negocios en República Dominicana<br><a href="https://ordinapos.com" style="color:#64748B">ordinapos.com</a></p>
</div>`;
    const textBody = `${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n--\nOrdina\nPunto de venta para negocios en República Dominicana\nhttps://ordinapos.com`;

    await sendEmail({
      from,
      to,
      subject: `Ordina · ${business.name} · ${kind} de ${amount} en el cierre del ${businessDate}`,
      html,
      text: textBody,
    });
  } catch (error) {
    logServerError("alerta de cierre por correo", error);
  }
}
