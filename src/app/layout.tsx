import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ordina · Sandra Empanadas",
  description: "Ventas, gastos, turnos y cierre diario en RD$.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#323E4F",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-DO">
      <body className="min-h-dvh bg-pos-bg text-pos-ink">{children}</body>
    </html>
  );
}
