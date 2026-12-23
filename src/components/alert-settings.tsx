"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatRD } from "@/lib/money";
import { Alert, Button, Card, CardTitle, Field, Input, useToast } from "./ui";

type SettingsResponse = { settings: { admin_email: string | null }; editable: boolean; email_ready: boolean };

/** AJUSTES · correo del admin que recibe la alerta cuando un cierre descuadra más de 100.00 en la moneda del negocio. */
export function AlertSettings() {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [saved, setSaved] = useState("");
  const [editable, setEditable] = useState(true);
  const [ready, setReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<SettingsResponse>("/api/settings")
      .then((d) => {
        const value = d.settings.admin_email ?? "";
        setEmail(value);
        setSaved(value);
        setEditable(d.editable);
        setReady(d.email_ready);
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Card>
      <CardTitle>Alertas de cierre</CardTitle>
      <form
        className="flex flex-col gap-4 p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          setBusy(true);
          try {
            const d = await api<SettingsResponse>("/api/settings", { method: "PUT", body: { admin_email: email.trim() } });
            const value = d.settings.admin_email ?? "";
            setEmail(value);
            setSaved(value);
            toast.show(value ? "Correo guardado" : "Alertas por correo desactivadas");
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-pos-slate">
          Si un cierre tiene un faltante o sobrante de más de {formatRD(10_000)}, se envía un correo a esta dirección. Nadie en caja lo ve.
        </p>
        <Field label="Correo del admin">
          {(id) => (
            <Input
              id={id}
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="admin@ejemplo.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={254}
              disabled={loading || !editable}
            />
          )}
        </Field>
        {!editable && <Alert tone="error">Falta la tabla de ajustes. Corre db/migrations/009_multitenant.sql en la base de datos.</Alert>}
        {editable && !ready && !loading && (
          <Alert>El envío de correos todavía no está configurado en el servidor (falta RESEND_API_KEY). El correo se guarda igual.</Alert>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" disabled={busy || loading || !editable || email.trim() === saved}>
          {busy ? "Guardando…" : "Guardar correo"}
        </Button>
      </form>
      {toast.node}
    </Card>
  );
}
