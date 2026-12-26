import type { Metadata } from "next";
import { ImpuestosView } from "@/components/impuestos/impuestos-view";

export const metadata: Metadata = { title: "Impuestos · Ordina" };

export default function Page() {
  return <ImpuestosView />;
}
