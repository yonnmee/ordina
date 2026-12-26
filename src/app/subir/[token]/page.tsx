import type { Metadata } from "next";
import { OrdinaLogo } from "@/components/logo";
import { getDb } from "@/lib/db";
import { SCAN_TARGET_LABEL } from "@/lib/scan-types";
import { findScanByToken, isScanToken } from "@/lib/scans";
import { PhoneUploadForm } from "./upload-form";

export const metadata: Metadata = { title: "Subir documento · Ordina", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** Página que abre el teléfono al escanear el QR. No pide sesión: el enlace de un solo uso es la llave. */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let scan: Awaited<ReturnType<typeof findScanByToken>> = null;
  let problem: string | null = null;
  if (!isScanToken(token)) problem = "Este enlace no es válido.";
  else {
    try {
      scan = await findScanByToken(await getDb(), token);
      if (!scan) problem = "Este enlace no es válido.";
      else if (scan.status === "expired") problem = "Este enlace venció. Genera un código QR nuevo en la computadora.";
      else if (scan.status === "done") problem = "Ya se subió un documento con este enlace. Revísalo en la computadora.";
    } catch {
      problem = "No se pudo abrir el enlace. Intenta de nuevo en un momento.";
    }
  }

  return (
    <main className="flex min-h-dvh justify-center p-4 sm:items-center">
      <div className="w-full max-w-md overflow-hidden rounded-panel border border-pos-edge bg-pos-card shadow-float">
        <div className="navy-curves flex justify-center px-6 py-7">
          <OrdinaLogo className="h-11 w-auto" />
        </div>
        <div className="px-5 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-7">
          {problem || !scan ? (
            <div className="text-center">
              <h1 className="text-xl font-bold tracking-tight">No se puede subir</h1>
              <p className="mt-2 text-sm text-pos-slate">{problem}</p>
            </div>
          ) : (
            <>
              <p className="text-center text-[13px] font-medium text-pos-slate">
                {scan.businessName} · {SCAN_TARGET_LABEL[scan.target]}
              </p>
              <h1 className="mt-1 text-center text-xl font-bold tracking-tight">Sube la factura</h1>
              <PhoneUploadForm token={token} target={scan.target} busyAtStart={scan.status === "processing"} />
            </>
          )}
        </div>
      </div>
    </main>
  );
}
