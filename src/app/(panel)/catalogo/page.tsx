import type { Metadata } from "next";
import { CatalogoView } from "@/components/catalogo-view";

export const metadata: Metadata = { title: "CATÁLOGO · Ordina" };

export default function Page() {
  return <CatalogoView />;
}
