"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { useBusiness } from "./business-context";
import { Alert, Card, CardTitle, cx, useToast } from "./ui";

const OPTIONS = [
  { value: false, title: "Ventas menos gastos", text: "Lo más sencillo: no hay que saber el costo de cada producto. Anota en Gastos todo lo que compras." },
  { value: true, title: "Con el costo de cada producto", text: "Más exacto: resta lo que costó lo vendido. En Catálogo escribes el costo o la receta de cada producto." },
];

/** AJUSTES · cada negocio elige cómo se calculan sus utilidades. Se guarda al tocar. */
export function ProfitSettings() {
  const router = useRouter();
  const toast = useToast();
  const { productCosts } = useBusiness();
  const [selected, setSelected] = useState(productCosts);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(value: boolean) {
    if (value === selected) return;
    setSelected(value);
    setBusy(true);
    setError(null);
    try {
      await api("/api/settings", { method: "PUT", body: { product_costs: value } });
      toast.show("Forma de calcular guardada");
      router.refresh(); // Inicio, Catálogo y Reportes leen la opción del panel
    } catch (e) {
      setSelected(!value);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle>Cómo calcular tus utilidades</CardTitle>
      <fieldset disabled={busy} className="flex flex-col gap-3 p-5">
        <legend className="sr-only">Cómo calcular tus utilidades</legend>
        {OPTIONS.map((o) => (
          <label key={o.title} className={cx("flex cursor-pointer items-start gap-3 rounded-2xl border p-4", selected === o.value ? "border-pos-brand bg-pos-brand-soft" : "border-pos-edge")}>
            <input type="radio" name="calculo-utilidades" checked={selected === o.value} onChange={() => choose(o.value)} className="mt-1 accent-pos-brand" />
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-pos-ink">{o.title}</span>
              <span className="block text-[0.8125rem] text-pos-slate">{o.text}</span>
            </span>
          </label>
        ))}
        <p className="text-xs text-pos-slate">Puedes cambiarlo cuando quieras: los costos que ya escribiste se conservan. Las recetas descuentan el inventario con cualquiera de las dos.</p>
        {error && <Alert tone="error">{error}</Alert>}
      </fieldset>
      {toast.node}
    </Card>
  );
}
