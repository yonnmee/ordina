import { redirect } from "next/navigation";
import { ShiftProvider } from "@/components/shift-context";
import { SidebarNav } from "@/components/sidebar-nav";
import { SupportPill } from "@/components/support-pill";
import { TopBar } from "@/components/top-bar";
import { hasSession } from "@/lib/session";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  if (!(await hasSession())) redirect("/login");
  return (
    <ShiftProvider>
      <div className="mx-auto flex min-h-dvh max-w-[1600px] flex-col gap-3 p-3 sm:gap-4 sm:p-4">
        <TopBar />
        <div className="flex flex-1 flex-col gap-3 sm:gap-4 xl:flex-row">
          <aside className="xl:w-52 xl:shrink-0">
            <SidebarNav />
          </aside>
          <main className="min-w-0 flex-1 pb-20">{children}</main>
        </div>
      </div>
      <SupportPill />
    </ShiftProvider>
  );
}
