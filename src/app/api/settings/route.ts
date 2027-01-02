import { recordAudit } from "@/lib/audit";
import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { requireAuthEmail } from "@/lib/auth-emails";
import { countAttempt } from "@/lib/attempts";
import { issueCode, type IssuedCode } from "@/lib/email-codes";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { CHANNELS, type Channel } from "@/lib/labels";
import { schemaFeatures } from "@/lib/schema";
import { alertRecipient, getSettings, isEmail, saveAlertEmail, saveSetting, SELECTABLE_CHANNELS } from "@/lib/settings";

/** Ajustes del negocio: correo del admin para alertas de cierre, canales activos y pie de recibo. */
export async function GET(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const db = await getDb();
    return Response.json({
      settings: await getSettings(db, session.businessId),
      editable: schemaFeatures().appSettings,
      alert_email_confirmed: (await alertRecipient(db, session.businessId))?.confirmed ?? true,
      email_ready: !!process.env.RESEND_API_KEY,
    });
  } catch (error) {
    return handleError(error, "GET /api/settings");
  }
}

/**
 * Cuerpo (cada campo es opcional): { admin_email, active_channels: ["counter", "whatsapp"], receipt_footer, product_costs (true o false) }.
 * Si admin_email es nuevo no se guarda todavía: se le manda un código, la respuesta trae `confirm` y se termina en
 * POST /api/settings/alert-email. Siempre pide el código, también para el correo del dueño; solo se guarda de una vez
 * quitar el correo o volver a guardar el que ya está confirmado.
 */
export async function PUT(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const { businessId } = session;
    const db = await getDb();
    const body = await readJson(request);
    let confirm: IssuedCode | null = null;
    if (body.admin_email !== undefined) {
      const email = text(body.admin_email, "el correo del admin", { max: 254, required: false })?.toLowerCase() ?? null;
      if (email && !isEmail(email)) throw new HttpError(400, "Ese correo no es válido.");
      const current = (await getSettings(db, businessId)).admin_email;
      const known = !email || (email === current && !!(await alertRecipient(db, businessId))?.confirmed);
      if (known) {
        await saveAlertEmail(db, businessId, email);
      } else {
        requireAuthEmail();
        await countAttempt(db, "alert_code", businessId, null);
        confirm = await issueCode(request, { purpose: "alert", email, alert: { businessId } });
      }
    }
    if (body.receipt_footer !== undefined) {
      await saveSetting(db, businessId, "receipt_footer", text(body.receipt_footer, "el pie del recibo", { max: 300, required: false }));
    }
    if (body.product_costs !== undefined) {
      if (typeof body.product_costs !== "boolean") throw new HttpError(400, "Elige cómo calcular las utilidades.");
      if (body.product_costs && !schemaFeatures().recipes) throw new HttpError(409, "Los costos todavía no están activos en la base de datos (falta la migración 017).");
      await saveSetting(db, businessId, "product_costs", body.product_costs ? "1" : "0");
    }
    if (body.active_channels !== undefined) {
      if (!Array.isArray(body.active_channels) || !body.active_channels.every((c) => CHANNELS.includes(c as Channel))) {
        throw new HttpError(400, "Canales no válidos.");
      }
      const wanted = new Set<Channel>(["counter", ...(body.active_channels as Channel[]).filter((c) => SELECTABLE_CHANNELS.includes(c))]);
      // "app" lo conserva quien ya lo tenía: se activa al generar la llave de pedidos web.
      const current = (await getSettings(db, businessId)).active_channels;
      if (current.includes("app")) wanted.add("app");
      await saveSetting(db, businessId, "active_channels", [...wanted].join(","));
    }
    const changed = [
      body.receipt_footer !== undefined && "pie del recibo",
      body.product_costs !== undefined && `utilidades ${body.product_costs ? "con costos" : "sin costos"}`,
      body.active_channels !== undefined && "canales de venta",
    ].filter(Boolean);
    if (changed.length > 0) await recordAudit(session, "settings.update", { entity: "settings", detail: changed.join(", ") });
    return Response.json({ settings: await getSettings(db, businessId), confirm });
  } catch (error) {
    return handleError(error, "PUT /api/settings");
  }
}
