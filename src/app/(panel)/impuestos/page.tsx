import { Construction } from "lucide-react";
import type { Metadata } from "next";
import { Card } from "@/components/ui";

export const metadata: Metadata = { title: "Impuestos · Ordina" };

/** Sección en preparación: por ahora solo muestra el aviso. */
export default function Page() {
  return (
    <Card className="flex flex-col items-center gap-4 px-6 py-16 text-center">
      <span aria-hidden className="flex h-14 w-14 items-center justify-center rounded-full bg-pos-brand-soft text-pos-brand">
        <Construction className="h-7 w-7" strokeWidth={1.9} />
      </span>
      <p className="text-lg font-semibold text-pos-ink">Estamos trabajando temporalmente</p>
    </Card>
  );
}
