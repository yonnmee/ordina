import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Landing } from "@/components/landing/landing";
import { googleReady, pendingGoogle } from "@/lib/google";
import { planPrice, PLANS } from "@/lib/plans";
import { pageSession } from "@/lib/session";
import { SITE_URL } from "@/lib/site";
import { turnstileSiteKey } from "@/lib/turnstile";
import { LoginForm, type LoginNotice } from "./login-form";

/** La única página que Google puede mostrar. Se abre en / y en /login; `canonical` le dice que la principal es /. */
export const metadata: Metadata = {
  title: "Ordina: punto de venta para negocios en República Dominicana",
  description: `Registra ventas, gastos, pedidos e inventario y cuadra tu caja en cada turno, desde el teléfono o la computadora. Planes desde ${planPrice(PLANS[0])} al mes + ITBIS.`,
  robots: { index: true, follow: true },
  alternates: { canonical: `${SITE_URL}/` },
};

/** Qué pasó al volver de Google (/login?google=…). Solo se muestran estos textos, nunca lo que traiga la dirección. */
const GOOGLE_NOTICES: Record<string, LoginNotice> = {
  cancelado: { tone: "info", text: "No se completó la entrada con Google. Puedes intentarlo de nuevo o usar tu contraseña." },
  vencido: { tone: "error", text: "Pasó mucho tiempo o se abrió en otra ventana. Vuelve a tocar «Continuar con Google»." },
  error: { tone: "error", text: "No se pudo entrar con Google. Intenta de nuevo o usa tu contraseña." },
  "otra-cuenta": { tone: "error", text: "Ese correo ya está conectado a otra cuenta de Google. Entra con tu contraseña." },
  "sin-negocio": { tone: "error", text: "Tu cuenta no tiene ningún negocio activo." },
  "no-disponible": { tone: "error", text: "La entrada con Google no está disponible en este momento. Usa tu contraseña." },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ google?: string | string[]; entrar?: string | string[] }> }) {
  if (await pageSession()) redirect("/venta");
  const { google, entrar } = await searchParams;
  const result = typeof google === "string" ? google : "";
  const connect = result === "conectar" ? await pendingGoogle() : null;
  const notice: LoginNotice | null = connect
    ? {
        tone: "info",
        text: `Ya hay una cuenta de Ordina con ${connect.email}. Entra una vez con su contraseña y queda conectada con Google. Si no la recuerdas, usa «¿Olvidaste tu contraseña?».`,
      }
    : (GOOGLE_NOTICES[result === "conectar" ? "vencido" : result] ?? null);
  return (
    <Landing
      // Abierta de una vez si hay algo que explicar o si vino de un enlace de «Inicia sesión» (/login?entrar=1).
      loginOpen={!!notice || entrar === "1"}
      form={<LoginForm google={googleReady()} notice={notice} initialEmail={connect?.email ?? ""} siteKey={turnstileSiteKey()} />}
    />
  );
}
