import type { Metadata } from "next";
import { RecoverForm } from "./recover-form";

export const metadata: Metadata = { title: "Recuperar contraseña · Ordina" };

/** Abierta también con sesión: quien no tiene contraseña (o quiere cambiarla) la crea aquí. */
export default function RecoverPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <RecoverForm />
    </main>
  );
}
