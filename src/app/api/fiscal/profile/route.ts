import { MANAGER_ROLES, requireBusinessSession, requireRole } from "@/lib/auth";
import { getDb, withTransaction } from "@/lib/db";
import { listSequences, readySaleKinds, sequenceAlerts } from "@/lib/fiscal/ncfService";
import { getCertificateSummary, getProfile, saveProfile } from "@/lib/fiscal/profile";
import { handleError, readJson } from "@/lib/http";
import { schemaFeatures } from "@/lib/schema";

/** Configuración fiscal del negocio. La caja solo recibe lo que necesita VENTA. */
export async function GET(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    const db = await getDb();
    const profile = await getProfile(db, session.businessId);
    if (!MANAGER_ROLES.includes(session.role)) {
      const ready = profile ? readySaleKinds(await listSequences(db, session.businessId), profile) : [];
      return Response.json({
        available: schemaFeatures().fiscal,
        profile: profile && { fiscal_mode: profile.fiscal_mode, auto_issue: profile.auto_issue, contingency_source: profile.contingency_source },
        ready_kinds: ready,
      });
    }
    if (!schemaFeatures().fiscal) return Response.json({ available: false, profile: null });
    const sequences = await listSequences(db, session.businessId);
    const certificate = await getCertificateSummary(db, session.businessId);
    const ready_kinds = profile ? readySaleKinds(sequences, profile) : [];
    const alerts = profile ? sequenceAlerts(sequences, profile) : [];
    if (profile?.fiscal_mode === "ELECTRONIC") {
      if (!certificate?.is_valid) alerts.unshift("El certificado digital venció o no está cargado: no se pueden firmar comprobantes electrónicos.");
      else if (certificate.days_left <= 30) alerts.unshift(`El certificado digital vence en ${certificate.days_left} día(s).`);
    }
    return Response.json({ available: true, profile, certificate, sequences, ready_kinds, alerts, encryption_ready: (process.env.FISCAL_ENCRYPTION_KEY ?? "").length >= 32 });
  } catch (error) {
    return handleError(error, "GET /api/fiscal/profile");
  }
}

/** Guarda los datos fiscales, el modo (tradicional o electrónico) y el ambiente de la DGII. */
export async function PUT(request: Request) {
  try {
    const session = await requireBusinessSession(request);
    requireRole(session, MANAGER_ROLES);
    const body = await readJson(request);
    await withTransaction((conn) => saveProfile(conn, session.businessId, body));
    return Response.json({ ok: true });
  } catch (error) {
    return handleError(error, "PUT /api/fiscal/profile");
  }
}
