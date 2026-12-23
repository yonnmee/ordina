import type { Metadata } from "next";
import { ReporteView } from "@/components/reporte-view";

export const metadata: Metadata = { title: "Reportes · Ordina" };

export default function Page() {
  return <ReporteView />;
}
