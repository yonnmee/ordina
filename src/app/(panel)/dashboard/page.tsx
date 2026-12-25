import type { Metadata, Viewport } from "next";
import { DashboardView } from "@/components/dashboard-view";

export const metadata: Metadata = { title: "Inicio · Ordina" };

export const viewport: Viewport = {
  themeColor: [
    { media: "(max-width: 767.98px)", color: "#E6EFFC" },
    { media: "(min-width: 768px)", color: "#FFFFFF" },
  ],
};

export default function Page() {
  return (
    <>
      <div aria-hidden="true" className="ordina-bg" />
      <DashboardView />
    </>
  );
}
