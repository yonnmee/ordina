"use client";

import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/client";
import { useTurnstile } from "./turnstile";
import { Alert, Button, Field, Input } from "./ui";

/** Lo que devuelven /api/auth/register, /password/forgot, /auth/login (202) y /code/resend. */
export type IssuedCode = { verification_id: string; resend_seconds: number; expires_minutes: number };

/** Paso "escribe el código que te llegó por correo". Sirve para el registro y para recuperar la contraseña. */
export function CodeStep({
  issued: first,
  siteKey,
  intro,
  submitLabel,
  busyLabel,
  ready = true,
  onSubmit,
  onBack,
  backLabel = "Cambiar el correo",
  className = "px-5 pt-5 pb-6 sm:px-8",
  children,
}: {
  issued: IssuedCode;
  /** Clave de Turnstile: pedir otro código manda un correo, así que también se verifica. null = apagado. */
  siteKey: string | null;
  intro: ReactNode;
  submitLabel: string;
  busyLabel: string;
  /** Si hay más campos (children), si ya están completos. */
  ready?: boolean;
  /** Lanza un error con el mensaje para mostrar. Si termina bien, la página cambia. */
  onSubmit: (verificationId: string, code: string) => Promise<void>;
  /** Volver a escribir el correo. Sin esto no hay botón (con Google el correo no se puede cambiar). */
  onBack?: () => void;
  backLabel?: string;
  /** Margen del formulario; "" si ya va dentro de una tarjeta con el suyo. */
  className?: string;
  children?: ReactNode;
}) {
  const human = useTurnstile(siteKey, "resend");
  const [issued, setIssued] = useState(first);
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(first.resend_seconds);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function resend() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const next = await api<IssuedCode>("/api/auth/code/resend", { body: { verification_id: issued.verification_id, turnstile_token: human.token } });
      setIssued(next);
      setWait(next.resend_seconds);
      setCode("");
      setNotice("Pedimos otro código. El anterior ya no sirve.");
    } catch (err) {
      setError((err as Error).message);
    }
    human.reset();
    setBusy(false);
  }

  return (
    <form
      className={`flex flex-col gap-4 ${className}`}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
          await onSubmit(issued.verification_id, code);
        } catch (err) {
          setError((err as Error).message);
          setBusy(false);
        }
      }}
    >
      <p className="text-sm text-pos-slate">{intro}</p>
      <Field label="Código de 6 dígitos" hint={`Vence en ${issued.expires_minutes} minutos. Si no lo ves, revisa el correo no deseado.`}>
        {(id) => (
          <Input
            id={id}
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            className="text-center text-xl font-semibold tracking-[0.4em] tabular-nums sm:text-xl"
          />
        )}
      </Field>
      {children}
      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert>{notice}</Alert>}
      <Button type="submit" variant="primary" size="lg" disabled={busy || code.length !== 6 || !ready}>
        {busy ? busyLabel : submitLabel}
      </Button>
      {wait <= 0 && human.widget}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {onBack && (
          <Button type="button" variant="ghost" size="sm" onClick={onBack} disabled={busy}>
            {backLabel}
          </Button>
        )}
        <Button type="button" variant="ghost" size="sm" onClick={resend} disabled={busy || wait > 0 || !human.ready}>
          {wait > 0 ? `Enviar otro código en ${wait} s` : "Enviar otro código"}
        </Button>
      </div>
    </form>
  );
}
