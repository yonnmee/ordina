import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cache } from "react";
import { BusinessProvider } from "@/components/business-context";
import { CommandSearch } from "@/components/command-search";
import { MobileTabBar, PageTitle, Sidebar } from "@/components/nav";
import { ShiftProvider } from "@/components/shift-context";
import { TopBar } from "@/components/top-bar";
import { accountName, getBusiness } from "@/lib/accounts";
import { getDb } from "@/lib/db";
import { pageSession } from "@/lib/session";
import { getSettings } from "@/lib/settings";

/** Sesión + negocio + ajustes de la solicitud (una sola vez aunque el layout y los metadatos los pidan). */
const loadPanelContext = cache(async () => {
  const session = await pageSession();
  if (!session) return null;
  const db = await getDb();
  const [business, settings, userName] = await Promise.all([getBusiness(db, session.businessId), getSettings(db, session.businessId), accountName(db, session.userId)]);
  if (!business || !business.is_active) return null;
  return { session, business, settings, userName };
});

export async function generateMetadata(): Promise<Metadata> {
  const ctx = await loadPanelContext();
  return { title: ctx ? `${ctx.business.name} · Ordina` : "Ordina" };
}

/**
 * Distribución: menú lateral (completo en computadora, solo iconos en tableta, o contraído u oculto a elección) y
 * barra superior; en móvil, encabezado con el título y barra inferior fija.
 */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const ctx = await loadPanelContext();
  if (!ctx) redirect("/api/auth/logout");
  const { session, business, settings, userName } = ctx;
  return (
    <BusinessProvider business={business} role={session.role} channels={settings.active_channels} receiptFooter={settings.receipt_footer} productCosts={settings.product_costs} userName={userName}>
    <ShiftProvider>
      {/* En móvil toda sección mide más que la pantalla. Si una casi cabe justa (Catálogo con pocos productos), el iPhone
          esconde la barra del navegador al abrirla y a veces deja la página corrida: los toques caen en otro botón. */}
      <div data-panel className="min-h-dvh max-md:min-h-[calc(100lvh+6rem)] print:min-h-0 md:pl-rail wide:pl-sidebar menu-off:pl-0 print:pl-0">
        <Sidebar />
        <TopBar />
        <div className="mx-auto flex max-w-[1600px] flex-col gap-4 px-4 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 md:px-4 md:pb-10 lg:px-5 xl:px-6">
          <PageTitle />
          <main className="min-w-0">{children}</main>
        </div>
      </div>
      <MobileTabBar />
      <CommandSearch />
    </ShiftProvider>
    </BusinessProvider>
  );
}
