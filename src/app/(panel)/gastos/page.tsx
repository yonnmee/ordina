import type { Metadata } from "next";
import { GastosView } from "@/components/gastos-view";

export const metadata: Metadata = { title: "Gastos · Ordina" };

export default function Page() {
  return <GastosView />;
}
