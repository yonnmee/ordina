import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cache } from "react";
import { BusinessProvider } from "@/components/business-context";
import { ShiftProvider } from "@/components/shift-context";
import { SidebarNav } from "@/components/sidebar-nav";
import { SupportPill } from "@/components/support-pill";
import { OrdinaLogo, OrdinaMark, TopBar } from "@/components/top-bar";
import { getBusiness } from "@/lib/business";
import { getDb } from "@/lib/db";
import { pageSession } from "@/lib/session";
import { getSettings } from "@/lib/settings";

/** Sesión + negocio + ajustes de la solicitud (una sola vez aunque el layout y los metadatos los pidan). */
const loadPanelContext = cache(async () => {
  const session = await pageSession();
  if (!session) return null;
  const db = await getDb();
  const business = await getBusiness(db, session.businessId);
  if (!business || !business.is_active) return null;
  return { session, business, settings: await getSettings(db, session.businessId) };
});

export async function generateMetadata(): Promise<Metadata> {
  const ctx = await loadPanelContext();
  return { title: ctx ? `${ctx.business.name} · Ordina` : "Ordina" };
}

/**
 * Distribución (según el boceto): logo arriba a la izquierda, sobre el menú lateral,
 * y a su derecha la barra con el nombre del negocio. Ocupa todo el ancho de la ventana.
 */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const ctx = await loadPanelContext();
  if (!ctx) redirect("/login");
  const { session, business, settings } = ctx;
  return (
    <BusinessProvider business={business} role={session.role} channels={settings.active_channels} receiptFooter={settings.receipt_footer}>
    <ShiftProvider>
      <div className="grid min-h-dvh w-full grid-cols-[auto_minmax(0,1fr)] content-start gap-3 p-3 sm:gap-4 sm:p-4 xl:grid-cols-[13rem_minmax(0,1fr)]">
        <Link href="/venta" aria-label="Ordina · ir a VENTA" className="no-print flex items-center xl:justify-center">
          <OrdinaMark className="h-10 w-10 sm:hidden" />
          <OrdinaLogo className="hidden h-10 w-auto sm:block xl:h-12" />
        </Link>
        <TopBar />
        <aside className="col-span-2 xl:col-span-1">
          <SidebarNav />
        </aside>
        <main className="col-span-2 min-w-0 pb-20 xl:col-span-1">{children}</main>
      </div>
      <SupportPill />
    </ShiftProvider>
    </BusinessProvider>
  );
}
