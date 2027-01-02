import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import { APPEARANCE_SCRIPT } from "@/lib/appearance";
import "./globals.css";

// Letra propia de Ordina. next/font la descarga al compilar y la sirve desde nuestro servidor: el navegador no llama a Google.
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });

export const metadata: Metadata = {
  title: "Ordina",
  description: "Ventas, gastos, turnos y cierre diario para tu negocio.",
  // Nada sale en Google salvo la página que lo permita: hoy, solo la de entrada (login/page.tsx).
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#FFFFFF",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // El script pone data-tone y data-theme antes del primer pintado; por eso se ignora esa diferencia.
    <html lang="es-DO" className={manrope.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_SCRIPT }} />
      </head>
      <body className="min-h-dvh text-pos-ink">{children}</body>
    </html>
  );
}
