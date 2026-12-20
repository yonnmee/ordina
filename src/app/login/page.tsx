import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { hasSession } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Iniciar sesión · Ordina" };

export default async function LoginPage() {
  if (await hasSession()) redirect("/venta");
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <LoginForm />
    </main>
  );
}
