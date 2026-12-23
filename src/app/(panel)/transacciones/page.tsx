import type { Metadata } from "next";
import { TransaccionesView } from "@/components/transacciones-view";

export const metadata: Metadata = { title: "Transacciones · Ordina" };

export default function Page() {
  return <TransaccionesView />;
}
