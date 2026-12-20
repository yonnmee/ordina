import type { Metadata } from "next";
import { PedidosView } from "@/components/pedidos-view";

export const metadata: Metadata = { title: "PEDIDOS · Ordina" };

export default function Page() {
  return <PedidosView />;
}
