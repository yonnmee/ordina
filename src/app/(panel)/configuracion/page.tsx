import type { Metadata } from "next";
import { ConfigView } from "@/components/config-view";

export const metadata: Metadata = { title: "CONFIGURACIÓN · Ordina" };

export default function Page() {
  return <ConfigView />;
}
