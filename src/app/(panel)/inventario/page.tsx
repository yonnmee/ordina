import type { Metadata } from "next";
import { InventarioView } from "@/components/inventario-view";

export const metadata: Metadata = { title: "Inventario · Ordina" };

export default function Page() {
  return <InventarioView />;
}
