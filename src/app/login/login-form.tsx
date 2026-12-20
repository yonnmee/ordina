"use client";

import { useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { OrdinaMark } from "@/components/top-bar";
import { api } from "@/lib/client";

export function LoginForm() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="w-full max-w-sm overflow-hidden rounded-3xl border border-pos-slate/25 bg-pos-card">
      <div className="flex flex-col items-center gap-2 bg-pos-header px-6 py-8">
        <div className="flex items-center gap-2.5">
          <OrdinaMark className="h-9 w-9" />
          <span className="text-2xl font-bold tracking-[0.18em] text-pos-ice">ORDINA</span>
        </div>
        <p className="text-sm font-medium text-white">Sandra Empanadas</p>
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
