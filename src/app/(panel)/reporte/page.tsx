import type { Metadata } from "next";
import { ReporteView } from "@/components/reporte-view";

export const metadata: Metadata = { title: "REPORTE · Ordina" };

export default function Page() {
  return <ReporteView />;
}
