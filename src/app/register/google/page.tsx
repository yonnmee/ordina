import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { pendingGoogle } from "@/lib/google";
import { pageSession } from "@/lib/session";
import { turnstileSiteKey } from "@/lib/turnstile";
import { GoogleRegisterForm } from "./google-register-form";

export const metadata: Metadata = { title: "Registrar negocio · Ordina" };

/** Último paso del registro con Google. El correo sale de la cookie firmada que dejó /api/auth/google/callback. */
export default async function GoogleRegisterPage() {
  if (await pageSession()) redirect("/dashboard");
  const identity = await pendingGoogle();
  if (!identity) redirect("/login?google=vencido");
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <GoogleRegisterForm email={identity.email} name={identity.name ?? ""} siteKey={turnstileSiteKey()} />
    </main>
  );
}
