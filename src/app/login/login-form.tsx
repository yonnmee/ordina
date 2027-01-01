"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CodeStep, type IssuedCode } from "@/components/code-step";
import { useTurnstile } from "@/components/turnstile";
import { Alert, Button, Field, Input } from "@/components/ui";
import { GoogleOption } from "@/components/google-button";
import { api } from "@/lib/client";

export type LoginNotice = { tone: "info" | "error"; text: string };

export function LoginForm({ google, notice, siteKey }: { google: boolean; notice: LoginNotice | null; siteKey: string | null }) {
  const human = useTurnstile(siteKey, "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<IssuedCode | null>(null);
  const form = useRef<HTMLFormElement>(null);

  // Foco en el correo. Espera un cuadro: la ventana se abre después de este efecto y pone el foco en «Cerrar».
  useEffect(() => {
    const frame = requestAnimationFrame(() =>
      form.current?.querySelector<HTMLInputElement>("input[type=email]")?.focus({ preventScroll: true }),
    );
    return () => cancelAnimationFrame(frame);
  }, []);

  // Dispositivo que Ordina no conoce: la contraseña ya estaba bien, falta el código que se mandó al correo.
  if (issued) {
    return (
      <CodeStep
        issued={issued}
        siteKey={siteKey}
        className=""
        intro={
          <>
            Entraste desde un dispositivo que no conocemos. Para cuidar tu cuenta, te enviamos un código a <b className="break-all text-pos-ink">{email.trim()}</b>.
          </>
        }
        submitLabel="Confirmar y entrar"
        busyLabel="Entrando…"
        backLabel="Volver"
        onBack={() => setIssued(null)}
        onSubmit={async (verification_id, code) => {
          const d = await api<{ redirect?: string }>("/api/auth/login/verify", { body: { verification_id, code } });
          window.location.href = d.redirect ?? "/venta";
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      {google && <GoogleOption divider="o con tu correo" className="" />}
      <form
        ref={form}
        className="flex flex-col gap-3.5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const d = await api<{ redirect?: string; code_required?: boolean } & Partial<IssuedCode>>("/api/auth/login", {
              body: { email: email.trim(), password, turnstile_token: human.token },
            });
            if (d.code_required) {
              setIssued(d as IssuedCode);
              setPassword("");
              setBusy(false);
              human.reset();
              return;
            }
            window.location.href = d.redirect ?? "/venta";
          } catch (err) {
            setError((err as Error).message);
            setBusy(false);
            human.reset();
          }
        }}
      >
        <Field label="Correo">
          {(id) => (
            <Input id={id} type="email" inputMode="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} />
          )}
        </Field>
        <Field label="Contraseña">
          {(id) => (
            <Input id={id} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} maxLength={200} />
          )}
        </Field>
        <Link href="/recuperar" className="-my-2 inline-flex h-11 items-center self-end text-sm font-semibold text-pos-link underline-offset-2 hover:underline">
          ¿Olvidaste tu contraseña?
        </Link>
        {human.widget}
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" size="lg" disabled={busy || !email || !password || !human.ready}>
          {busy ? "Ingresando…" : "Ingresar"}
        </Button>
        <p className="-my-2.5 text-center text-sm text-pos-slate">
          ¿Aún no tienes cuenta?{" "}
          <Link href="/register" className="inline-block py-3 font-semibold text-pos-link underline-offset-2 hover:underline">
            Registra tu negocio
          </Link>
        </p>
      </form>
    </div>
  );
}
