import type { Metadata } from "next";
import { GastosView } from "@/components/gastos-view";

export const metadata: Metadata = { title: "GASTOS · Ordina" };

export default function Page() {
  return <GastosView />;
}
