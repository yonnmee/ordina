import type { Metadata } from "next";
import { FlujoView } from "@/components/flujo-view";

export const metadata: Metadata = { title: "Flujo de caja · Ordina" };

export default function Page() {
  return <FlujoView />;
}
