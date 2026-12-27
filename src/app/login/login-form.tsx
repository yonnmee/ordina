"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { AuthShell } from "@/components/auth-shell";
import { api } from "@/lib/client";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <AuthShell title="Inicia sesión">
      <form
        className="flex flex-col gap-4 p-6 sm:px-8"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const d = await api<{ redirect?: string }>("/api/auth/login", { body: { email: email.trim(), password } });
            window.location.href = d.redirect ?? "/venta";
          } catch (err) {
            setError((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <Field label="Correo">
          {(id) => (
            <Input id={id} type="email" inputMode="email" autoComplete="email" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
          )}
        </Field>
        <Field label="Contraseña">
          {(id) => (
            <Input id={id} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} maxLength={200} />
          )}
        </Field>
        <Link href="/recuperar" className="-mt-1 self-end text-sm font-semibold text-pos-link underline-offset-2 hover:underline">
          ¿Olvidaste tu contraseña?
        </Link>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" size="lg" disabled={busy || !email || !password}>
          {busy ? "Entrando…" : "Entrar"}
        </Button>
        <p className="text-center text-sm text-pos-slate">
          ¿Aún no tienes cuenta?{" "}
          <Link href="/register" className="font-semibold text-pos-link underline-offset-2 hover:underline">
            Registra tu negocio
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
