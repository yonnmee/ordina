import "server-only";
import { getBusiness } from "./accounts";
import { getDb } from "./db";
import { logServerError } from "./http";
import { formatRD } from "./money";
import { getSettings } from "./settings";
import type { ShiftClosing } from "./types";

/** Descuadre a partir del cual se avisa por correo: más de 100.00 en la moneda del negocio (faltante o sobrante). */
export const CLOSING_ALERT_THRESHOLD_CENTS = 10_000;

export function needsClosingAlert(differenceCents: number): boolean {
  return Math.abs(differenceCents) > CLOSING_ALERT_THRESHOLD_CENTS;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/**
 * Alerta silenciosa: si el cierre tiene un descuadre mayor a 100.00, envía un correo al admin DE ESE NEGOCIO
 * (el correo se guarda en AJUSTES). Usa Resend con RESEND_API_KEY y ALERT_FROM_EMAIL.
 * Nunca lanza errores: si algo falla, solo queda anotado en los logs y el cierre ya está guardado.
 */
export async function sendClosingAlert(businessId: string, closing: ShiftClosing, businessDate: string): Promise<void> {
  try {
    if (!needsClosingAlert(closing.difference_cents)) return;
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.ALERT_FROM_EMAIL || "Ordina <onboarding@resend.dev>";
    if (!apiKey) {
      console.warn("[ordina] Alerta de cierre sin enviar: falta RESEND_API_KEY.");
      return;
    }
    const db = await getDb();
    const business = await getBusiness(db, businessId);
    if (!business) return;
    const symbol = business.currency_symbol;
    const { admin_email: to } = await getSettings(db, businessId);
    if (!to) {
      console.warn("[ordina] Alerta de cierre sin enviar: no hay correo del admin en AJUSTES.");
      return;
    }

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
<p style="color:#64748B;font-size:12px">Aviso automático de Ordina · ${escapeHtml(business.name)}. Se envía cuando el descuadre pasa de ${escapeHtml(formatRD(CLOSING_ALERT_THRESHOLD_CENTS, symbol))}.</p>
</div>`;
    const textBody = rows.map(([k, v]) => `${k}: ${v}`).join("\n");

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [to],
        subject: `Ordina · ${business.name} · ${kind} de ${amount} en el cierre del ${businessDate}`,
        html,
        text: textBody,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error(`[ordina] Resend respondió ${res.status} al enviar la alerta de cierre: ${detail.slice(0, 300)}`);
    }
  } catch (error) {
    logServerError("alerta de cierre por correo", error);
  }
}
