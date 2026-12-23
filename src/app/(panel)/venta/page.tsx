import type { Metadata } from "next";
import { VentaView } from "@/components/venta-view";

export const metadata: Metadata = { title: "Venta · Ordina" };

export default function Page() {
  return <VentaView />;
}
