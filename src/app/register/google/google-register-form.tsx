"use client";

import Link from "next/link";
import { useState } from "react";
import { AuthShell } from "@/components/auth-shell";
import { CodeStep, type IssuedCode } from "@/components/code-step";
import { Alert, Button, Field, Input } from "@/components/ui";
import { api } from "@/lib/client";

export function GoogleRegisterForm({ email, name, siteKey }: { email: string; name: string; siteKey: string | null }) {
  const [fullName, setFullName] = useState(name);
  const [businessName, setBusinessName] = useState("");
  const [currency, setCurrency] = useState("RD$");
  const [issued, setIssued] = useState<IssuedCode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (issued) {
    return (
      <AuthShell title="Confirma tu correo">
        <CodeStep
          issued={issued}
          siteKey={siteKey}
          intro={
            <>
              Enviamos un correo a <b className="break-all text-pos-ink">{email}</b>. Escribe el código que trae para terminar de crear tu cuenta.
            </>
          }
          submitLabel="Confirmar y entrar"
          busyLabel="Creando tu cuenta…"
          onSubmit={async (verification_id, code) => {
            const d = await api<{ redirect?: string }>("/api/auth/register/verify", { body: { verification_id, code } });
            window.location.href = d.redirect ?? "/dashboard";
          }}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Un paso más" text="Dinos cómo se llama tu negocio y listo.">
      <form
        className="flex flex-col gap-4 px-5 pt-5 pb-6 sm:px-8"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          setBusy(true);
          try {
            const d = await api<{ redirect?: string } & Partial<IssuedCode>>("/api/auth/google/register", {
              body: { full_name: fullName.trim(), business_name: businessName.trim(), currency_symbol: currency.trim() || "RD$" },
            });
            if (d.verification_id) {
              setIssued(d as IssuedCode);
              setBusy(false);
            } else {
              window.location.href = d.redirect ?? "/dashboard";
            }
          } catch (err) {
            setError((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <p className="text-center text-sm text-pos-slate">
          Vas a entrar con <b className="block break-all text-pos-ink">{email}</b>
        </p>
        <Field label="Nombre del negocio">
          {(id) => <Input id={id} autoComplete="organization" autoFocus required value={businessName} onChange={(e) => setBusinessName(e.target.value)} maxLength={120} />}
        </Field>
        <Field label="Tu nombre completo">
          {(id) => <Input id={id} autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={120} />}
        </Field>
        <Field label="Moneda" hint="Símbolo que verás en los montos (RD$, US$, €…). Lo puedes cambiar después.">
          {(id) => <Input id={id} required value={currency} onChange={(e) => setCurrency(e.target.value)} maxLength={8} />}
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" size="lg" disabled={busy || !fullName.trim() || !businessName.trim()}>
          {busy ? "Creando tu cuenta…" : "Crear cuenta"}
        </Button>
        <p className="text-center text-sm text-pos-slate">
          ¿No es tu cuenta?{" "}
          <Link href="/login?entrar=1" className="font-semibold text-pos-link underline-offset-2 hover:underline">
            Usar otra
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
