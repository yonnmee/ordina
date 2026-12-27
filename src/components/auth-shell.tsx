import Link from "next/link";
import type { ReactNode } from "react";
import { OrdinaLogo } from "./logo";

/** Tarjeta blanca de los formularios sin sesión. */
export function AuthCard({ title, text, level: Title = "h1", children }: { title: string; text?: string; level?: "h1" | "h2"; children: ReactNode }) {
  return (
    <div className="w-full rounded-panel border border-pos-edge bg-pos-card shadow-float">
      <div className="px-5 pt-5 text-center sm:px-8 sm:pt-7">
        <Title className="text-2xl leading-tight font-bold tracking-tight text-pos-ink">{title}</Title>
        {text && <p className="mt-1.5 text-sm text-pos-slate">{text}</p>}
      </div>
      {children}
    </div>
  );
}

/** Marco de registrarse y recuperar contraseña: logo sobre fondo pálido y formulario en tarjeta. */
export function AuthShell({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <div className="flex w-full max-w-md flex-col items-center gap-5 py-2">
      {/* Fondo de toda la pantalla, detrás de la tarjeta. */}
      <div aria-hidden className="brand-wash fixed inset-0 -z-10" />
      <Link href="/login" aria-label="Ordina · ir a la página de entrada" className="flex h-12 items-center rounded-lg">
        <OrdinaLogo className="h-11 w-auto" />
      </Link>
      <AuthCard title={title} text={text}>
        {children}
      </AuthCard>
      <Link href="/login#planes" className="inline-flex h-11 items-center rounded-lg text-sm font-semibold text-pos-link underline-offset-2 hover:underline">
        Ver los planes de Ordina
      </Link>
    </div>
  );
}
