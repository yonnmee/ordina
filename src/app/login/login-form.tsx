"use client";

import { useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { OrdinaLogo } from "@/components/logo";
import { api } from "@/lib/client";

export function LoginForm() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="w-full max-w-sm rounded-card border border-pos-line bg-pos-card shadow-card">
      <div className="flex flex-col items-center gap-3 px-6 pt-9 pb-3">
        <OrdinaLogo className="h-12 w-auto" />
        <p className="text-sm font-medium text-pos-slate">Sandra Empanadas</p>
      </div>
      <form
        className="flex flex-col gap-4 p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api("/api/admin/login", { body: { password } });
            window.location.href = "/venta";
          } catch (err) {
            setError((err as Error).message);
            setBusy(false);
          }
        }}
      >
        <Field label="Contraseña">
          {(id) => (
            <Input
              id={id}
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" size="lg" disabled={busy || !password}>
          {busy ? "Entrando…" : "Entrar"}
        </Button>
      </form>
    </div>
  );
}
