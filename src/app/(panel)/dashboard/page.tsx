import type { Metadata } from "next";
import { DashboardView } from "@/components/dashboard-view";

export const metadata: Metadata = { title: "Dashboard · Ordina" };

export default function Page() {
  return <DashboardView />;
}
