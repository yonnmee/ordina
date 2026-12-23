import { redirect } from "next/navigation";
import { MobileTabBar, Sidebar } from "@/components/nav";
import { ShiftProvider } from "@/components/shift-context";
import { TopBar } from "@/components/top-bar";
import { hasSession } from "@/lib/session";

/**
 * Distribución: en computadora, menú lateral fijo a la izquierda; en móvil y tableta,
 * barra inferior fija con cinco secciones (Ajustes se abre desde el encabezado).
 */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  if (!(await hasSession())) redirect("/login");
  return (
    <ShiftProvider>
      <div className="min-h-dvh lg:pl-24 xl:pl-56 print:pl-0">
        <Sidebar />
        <div className="mx-auto flex max-w-[1600px] flex-col gap-5 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:px-6 lg:gap-6 lg:pt-7 lg:pb-10">
          <TopBar />
          <main className="min-w-0">{children}</main>
        </div>
      </div>
      <MobileTabBar />
    </ShiftProvider>
  );
}
