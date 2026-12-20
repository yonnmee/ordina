import type { Metadata } from "next";
import { ConfigView } from "@/components/config-view";

export const metadata: Metadata = { title: "AJUSTES · Ordina" };

export default function Page() {
  return <ConfigView />;
}
