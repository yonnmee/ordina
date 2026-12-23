"use client";

import Link from "next/link";
import { useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { OrdinaLogo } from "@/components/top-bar";
import { api } from "@/lib/client";

export function RegisterForm() {
  const [fullName, setFullName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [currency, setCurrency] = useState("RD$");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="w-full max-w-md overflow-hidden rounded-3xl border border-pos-line bg-pos-card">
      <div className="flex flex-col items-center gap-3 border-b border-pos-line px-6 py-8">
        <OrdinaLogo className="h-12 w-auto" />
        <p className="text-base font-semibold text-pos-ink">Registra tu negocio</p>
        <p className="text-center text-sm text-pos-slate">Crea tu cuenta y empieza a vender en minutos.</p>
      </div>
      <form
        className="flex flex-col gap-4 p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (password.length < 8) return setError("La contraseña debe tener al menos 8 caracteres.");
          setBusy(true);
          try {
            const d = await api<{ redirect?: string }>("/api/auth/register", {
              body: { full_name: fullName.trim(), business_name: businessName.trim(), email: email.trim(), password, currency_symbol: currency.trim() || "RD$" },
            });
            window.location.href = d.redirect ?? "/dashboard";
          } catch (err) {
            setError((err as Error).message);
            setBusy(false);
          }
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
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" size="lg" disabled={busy || !fullName || !businessName || !email || !password}>
          {busy ? "Creando tu cuenta…" : "Crear cuenta"}
        </Button>
        <p className="text-center text-sm text-pos-slate">
          ¿Ya tienes cuenta?{" "}
          <Link href="/login" className="font-semibold text-pos-ink underline underline-offset-2">
            Inicia sesión
          </Link>
        </p>
      </form>
    </div>
  );
}
