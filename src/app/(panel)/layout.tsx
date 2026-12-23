import { redirect } from "next/navigation";
import { MobileTabBar, PageTitle, Sidebar } from "@/components/nav";
import { ShiftProvider } from "@/components/shift-context";
import { TopBar } from "@/components/top-bar";
import { hasSession } from "@/lib/session";

/**
 * Distribución: en computadora, menú lateral de 220 px y encabezado de 56 px;
 * en móvil y tableta, encabezado con el título y barra inferior fija.
 */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  if (!(await hasSession())) redirect("/login");
  return (
    <ShiftProvider>
      <div className="min-h-dvh lg:pl-[220px] print:pl-0">
        <Sidebar />
        <TopBar />
        <div className="mx-auto flex max-w-[1600px] flex-col gap-4 px-4 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 lg:pt-6 lg:pb-10">
          <PageTitle />
          <main className="min-w-0">{children}</main>
        </div>
      </div>
      <MobileTabBar />
    </ShiftProvider>
  );
}
