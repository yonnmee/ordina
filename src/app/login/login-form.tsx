"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { OrdinaLogo } from "@/components/top-bar";
import { api } from "@/lib/client";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="w-full max-w-sm overflow-hidden rounded-3xl border border-pos-line bg-pos-card">
      <div className="flex flex-col items-center gap-3 border-b border-pos-line px-6 py-8">
        <OrdinaLogo className="h-12 w-auto" />
        <p className="text-base font-semibold text-pos-ink">Inicia sesión</p>
      </div>
      <form
        className="flex flex-col gap-4 p-6"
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
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" size="lg" disabled={busy || !email || !password}>
          {busy ? "Entrando…" : "Entrar"}
        </Button>
        <p className="text-center text-sm text-pos-slate">
          ¿Aún no tienes cuenta?{" "}
          <Link href="/register" className="font-semibold text-pos-ink underline underline-offset-2">
            Registra tu negocio
          </Link>
        </p>
      </form>
    </div>
  );
}
