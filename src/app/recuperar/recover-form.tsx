"use client";

import Link from "next/link";
import { useState } from "react";
import { AuthShell } from "@/components/auth-shell";
import { CodeStep, type IssuedCode } from "@/components/code-step";
import { useTurnstile } from "@/components/turnstile";
import { Alert, Button, Field, Input } from "@/components/ui";
import { api } from "@/lib/client";

export function RecoverForm({ siteKey }: { siteKey: string | null }) {
  const human = useTurnstile(siteKey, "recover");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [issued, setIssued] = useState<IssuedCode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (issued) {
    return (
      <AuthShell title="Crea una contraseña nueva">
        <CodeStep
          issued={issued}
          siteKey={siteKey}
          intro={
            <>
              Si <b className="break-all text-pos-ink">{email.trim()}</b> tiene una cuenta en Ordina, le enviamos un código.
            </>
          }
          submitLabel="Guardar y entrar"
          busyLabel="Guardando…"
          ready={password.length >= 8}
          onBack={() => setIssued(null)}
          onSubmit={async (verification_id, code) => {
            const d = await api<{ redirect?: string }>("/api/auth/password/reset", { body: { verification_id, code, password } });
            window.location.href = d.redirect ?? "/venta";
          }}
        >
          <Field label="Contraseña nueva" hint="Mínimo 8 caracteres. Se cerrarán las sesiones abiertas en otros equipos.">
            {(id) => (
              <Input id={id} type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} maxLength={200} />
            )}
          </Field>
        </CodeStep>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Recupera tu contraseña" text="Te enviamos un código de 6 dígitos a tu correo para crear una nueva.">
      <form
        className="flex flex-col gap-4 px-5 pt-5 pb-6 sm:px-8"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            setIssued(await api<IssuedCode>("/api/auth/password/forgot", { body: { email: email.trim(), turnstile_token: human.token } }));
          } catch (err) {
            setError((err as Error).message);
          }
          setBusy(false);
          human.reset();
        }}
      >
        <Field label="Correo">
          {(id) => (
            <Input id={id} type="email" inputMode="email" autoComplete="email" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
          )}
        </Field>
        {human.widget}
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" size="lg" disabled={busy || !email || !human.ready}>
          {busy ? "Enviando…" : "Enviar código"}
        </Button>
        <p className="text-center text-sm text-pos-slate">
          <Link href="/login?entrar=1" className="font-semibold text-pos-link underline-offset-2 hover:underline">
            Volver a ingresar
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
