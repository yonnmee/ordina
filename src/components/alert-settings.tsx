"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatRD } from "@/lib/money";
import { Alert, Button, Card, CardTitle, Field, Input, useToast } from "./ui";

type Saved = { settings: { admin_email: string | null } };
type SettingsResponse = Saved & { editable: boolean; email_ready: boolean; alert_email_confirmed: boolean };
type Pending = { verification_id: string; email: string };

/** AJUSTES · correo del admin que recibe la alerta cuando un cierre descuadra más de 100.00 en la moneda del negocio. */
export function AlertSettings() {
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [saved, setSaved] = useState("");
  const [editable, setEditable] = useState(true);
  const [ready, setReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(true);
  const [pending, setPending] = useState<Pending | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<SettingsResponse>("/api/settings")
      .then((d) => {
        const value = d.settings.admin_email ?? "";
        setEmail(value);
        setSaved(value);
        setEditable(d.editable);
        setReady(d.email_ready);
        setConfirmed(d.alert_email_confirmed);
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  }, []);

  function done(d: Saved) {
    const value = d.settings.admin_email ?? "";
    setEmail(value);
    setSaved(value);
    setConfirmed(true);
    setPending(null);
    setCode("");
    toast.show(value ? "Correo guardado" : "Alertas por correo desactivadas");
  }

  async function save() {
    const d = await api<Saved & { confirm: { verification_id: string } | null }>("/api/settings", { method: "PUT", body: { admin_email: email.trim() } });
    if (!d.confirm) return done(d);
    setCode("");
    setPending({ verification_id: d.confirm.verification_id, email: email.trim() });
  }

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
            if (pending) done(await api<Saved>("/api/settings/alert-email", { body: { verification_id: pending.verification_id, code } }));
            else await save();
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
              disabled={loading || !editable || !!pending}
            />
          )}
        </Field>
        {!editable && <Alert tone="error">Falta la tabla de ajustes. Corre db/migrations/009_multitenant.sql en la base de datos.</Alert>}
        {editable && !ready && !loading && (
          <Alert>El envío de correos todavía no está configurado en el servidor (falta RESEND_API_KEY). Solo puedes usar el correo de tu cuenta.</Alert>
        )}
        {!loading && !confirmed && !pending && (
          <Alert>Falta confirmar este correo. Mientras tanto, las alertas le llegan al dueño del negocio.</Alert>
        )}
        {pending && (
          <Field label="Código de 6 dígitos" hint={`Lo enviamos a ${pending.email}. Vence en 10 minutos.`}>
            {(id) => (
              <Input
                id={id}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                placeholder="000000"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              />
            )}
          </Field>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" disabled={busy || loading || !editable || (pending ? code.length !== 6 : email.trim() === saved && confirmed)}>
          {busy ? "Guardando…" : pending ? "Confirmar correo" : email.trim() === saved && !confirmed ? "Enviar código" : "Guardar correo"}
        </Button>
        {pending && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setPending(null);
              setError(null);
            }}
          >
            Cambiar el correo o pedir otro código
          </Button>
        )}
      </form>
      {toast.node}
    </Card>
  );
}
