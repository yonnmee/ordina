import type { Metadata } from "next";
import { connection } from "next/server";
import { turnstileSiteKey } from "@/lib/turnstile";
import { RecoverForm } from "./recover-form";

export const metadata: Metadata = { title: "Recuperar contraseña · Ordina" };

/** Abierta también con sesión: quien no tiene contraseña (o quiere cambiarla) la crea aquí. */
export default async function RecoverPage() {
  await connection(); // la clave de Turnstile se lee al abrir la página, no al compilar
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <RecoverForm siteKey={turnstileSiteKey()} />
    </main>
  );
}
