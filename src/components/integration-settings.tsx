"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Alert, Button, Card, CardTitle, Input, useToast } from "./ui";

type Integration = { api_key: string; created_at: string; rotated_at: string | null } | null;
type Fresh = { api_key: string; webhook_secret: string };

const ENDPOINTS = ["/api/integrations/app-orders  (POST)", "/api/integrations/app-catalog  (GET)"];

/** AJUSTES · llave propia de este negocio para recibir pedidos de su sitio o app web. */
export function IntegrationSettings() {
  const toast = useToast();
  const [integration, setIntegration] = useState<Integration | undefined>(undefined);
  const [fresh, setFresh] = useState<Fresh | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ integration: Integration }>("/api/business/integration")
      .then((d) => setIntegration(d.integration))
      .catch((e) => setError((e as Error).message));
  }, []);

  async function generate() {
    if (integration && !window.confirm("La llave actual dejará de funcionar. ¿Generar una nueva?")) return;
    setBusy(true);
    setError(null);
    try {
      const d = await api<Fresh & { created_at: string }>("/api/business/integration", { method: "POST", body: {} });
      setFresh({ api_key: d.api_key, webhook_secret: d.webhook_secret });
      setIntegration({ api_key: d.api_key, created_at: d.created_at, rotated_at: null });
      toast.show("Llave generada. Copia el secreto ahora.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle>Pedidos web</CardTitle>
      <div className="flex flex-col gap-4 p-5">
        <p className="text-sm text-pos-slate">
          Si tu negocio tiene un sitio o una app con pedidos, conéctalo con esta llave. Cada negocio tiene la suya: los pedidos
          entran solo a tu panel.
        </p>
        {integration === undefined && !error && <p className="text-sm text-pos-slate">Cargando…</p>}
        {integration === null && <Alert>Todavía no tienes una llave de pedidos web.</Alert>}
        {integration && (
          <div className="flex flex-col gap-3">
            <KeyRow label="Llave (x-ordina-api-key)" value={integration.api_key} onCopy={() => toast.show("Copiado")} />
            {fresh ? (
              <>
                <KeyRow label="Secreto (x-orders-webhook-secret)" value={fresh.webhook_secret} onCopy={() => toast.show("Copiado")} />
                <Alert>Guarda el secreto ahora: por seguridad no se vuelve a mostrar. Si lo pierdes, genera una llave nueva.</Alert>
              </>
            ) : (
              <p className="text-xs text-pos-slate">El secreto solo se muestra al generar la llave.</p>
            )}
            <ul className="text-xs text-pos-slate">
              {ENDPOINTS.map((e) => (
                <li key={e} className="font-mono">
                  {e}
                </li>
              ))}
            </ul>
          </div>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <Button variant={integration ? "outline" : "primary"} disabled={busy || integration === undefined} onClick={generate}>
          {busy ? "Generando…" : integration ? "Generar llave nueva" : "Generar llave"}
        </Button>
      </div>
      {toast.node}
    </Card>
  );
}

function KeyRow({ label, value, onCopy }: { label: string; value: string; onCopy: () => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-medium text-pos-slate">{label}</p>
      <div className="flex gap-2">
        <Input readOnly value={value} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <Button
          size="md"
          onClick={async () => {
            await navigator.clipboard?.writeText(value).catch(() => {});
            onCopy();
          }}
        >
          Copiar
        </Button>
      </div>
    </div>
  );
}
