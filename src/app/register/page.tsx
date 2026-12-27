import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { googleReady } from "@/lib/google";
import { pageSession } from "@/lib/session";
import { turnstileSiteKey } from "@/lib/turnstile";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Registrar negocio · Ordina" };

export default async function RegisterPage() {
  if (await pageSession()) redirect("/dashboard");
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <RegisterForm google={googleReady()} siteKey={turnstileSiteKey()} />
    </main>
  );
}
