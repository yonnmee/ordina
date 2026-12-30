import type { Metadata } from "next";
import { CertificacionView } from "@/components/impuestos/certificacion";

export const metadata: Metadata = { title: "Certificación DGII · Ordina" };

export default function Page() {
  return <CertificacionView />;
}
