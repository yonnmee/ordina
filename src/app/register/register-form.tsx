"use client";

import Link from "next/link";
import { useState } from "react";
import { useTurnstile } from "@/components/turnstile";
import { Alert, Button, Field, Input } from "@/components/ui";
import { AuthShell } from "@/components/auth-shell";
import { CodeStep, type IssuedCode } from "@/components/code-step";
import { GoogleOption } from "@/components/google-button";
import { api } from "@/lib/client";

export function RegisterForm({ google, siteKey }: { google: boolean; siteKey: string | null }) {
  const human = useTurnstile(siteKey, "register");
  const [fullName, setFullName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [currency, setCurrency] = useState("RD$");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<IssuedCode | null>(null);

  if (issued) {
    return (
      <AuthShell title="Confirma tu correo">
        <CodeStep
          issued={issued}
          siteKey={siteKey}
          intro={
            <>
              Enviamos un correo a <b className="break-all text-pos-ink">{email.trim()}</b>. Escribe el código que trae para terminar de crear tu cuenta.
            </>
          }
          submitLabel="Confirmar y entrar"
          busyLabel="Creando tu cuenta…"
          onBack={() => setIssued(null)}
          onSubmit={async (verification_id, code) => {
            const d = await api<{ redirect?: string }>("/api/auth/register/verify", { body: { verification_id, code } });
            window.location.href = d.redirect ?? "/dashboard";
          }}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Registra tu negocio" text="Crea tu cuenta y empieza a vender en minutos.">
      {google && <GoogleOption divider="o llena tus datos" />}
      <form
        className="flex flex-col gap-4 px-5 pt-5 pb-6 sm:px-8"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (password.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
          setBusy(true);
          try {
            setIssued(
              await api<IssuedCode>("/api/auth/register", {
                body: {
                  full_name: fullName.trim(),
                  business_name: businessName.trim(),
                  email: email.trim(),
                  password,
                  currency_symbol: currency.trim() || "RD$",
                  turnstile_token: human.token,
                },
              }),
            );
          } catch (err) {
            setError((err as Error).message);
          }
          setBusy(false);
          human.reset();
        }}
      >
        <Field label="Tu nombre completo">
          {(id) => <Input id={id} autoComplete="name" autoFocus required value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={120} />}
        </Field>
        <Field label="Nombre del negocio">
          {(id) => <Input id={id} autoComplete="organization" required value={businessName} onChange={(e) => setBusinessName(e.target.value)} maxLength={120} />}
        </Field>
        <Field label="Correo">
          {(id) => <Input id={id} type="email" inputMode="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />}
        </Field>
        <Field label="Contraseña" hint="Mínimo 8 caracteres.">
          {(id) => <Input id={id} type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} maxLength={200} />}
        </Field>
        <Field label="Moneda" hint="Símbolo que verás en los montos (RD$, US$, €…). Lo puedes cambiar después.">
          {(id) => <Input id={id} required value={currency} onChange={(e) => setCurrency(e.target.value)} maxLength={8} />}
        </Field>
        {human.widget}
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" size="lg" disabled={busy || !fullName || !businessName || !email || !password || !human.ready}>
          {busy ? "Enviando el código…" : "Crear cuenta"}
        </Button>
        <p className="-my-2.5 text-center text-sm text-pos-slate">
          ¿Ya tienes cuenta?{" "}
          <Link href="/login?entrar=1" className="inline-block py-3 font-semibold text-pos-link underline-offset-2 hover:underline">
            Ingresar
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
