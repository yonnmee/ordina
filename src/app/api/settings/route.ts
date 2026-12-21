import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { schemaFeatures } from "@/lib/schema";
import { getSettings, isEmail, saveSetting } from "@/lib/settings";

/** Ajustes generales: correo del admin para alertas de cierre. */
export async function GET(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const db = await getDb();
    return Response.json({
      settings: await getSettings(db),
      editable: schemaFeatures().appSettings,
      email_ready: !!process.env.RESEND_API_KEY,
    });
  } catch (error) {
    return handleError(error, "GET /api/settings");
  }
}

/** Cuerpo: { admin_email } (vacío para no enviar alertas). */
export async function PUT(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const db = await getDb();
    const body = await readJson(request);
    const email = text(body.admin_email, "el correo del admin", { max: 254, required: false });
    if (email && !isEmail(email)) throw new HttpError(400, "Ese correo no es válido.");
    await saveSetting(db, "admin_email", email ? email.toLowerCase() : null);
    return Response.json({ settings: await getSettings(db) });
  } catch (error) {
    return handleError(error, "PUT /api/settings");
  }
}
