import type { Metadata } from "next";
import { InventarioView } from "@/components/inventario-view";

export const metadata: Metadata = { title: "INVENTARIO · Ordina" };

export default function Page() {
  return <InventarioView />;
}
