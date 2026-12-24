import type { ReactNode } from "react";
import { OrdinaLogo } from "./logo";

/** Marco de las páginas sin sesión (entrar y registrarse): logo sobre azul marino y formulario en tarjeta blanca. */
export function AuthShell({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <div className="w-full max-w-md overflow-hidden rounded-panel border border-pos-edge bg-pos-card shadow-float">
      <div className="navy-curves flex justify-center px-6 py-9">
        <OrdinaLogo className="h-14 w-auto" />
      </div>
      <div className="px-6 pt-7 text-center sm:px-8">
        <h1 className="text-2xl leading-tight font-bold tracking-tight text-pos-ink">{title}</h1>
        {text && <p className="mt-1.5 text-sm text-pos-slate">{text}</p>}
      </div>
      {children}
    </div>
  );
}
