import { Check, ShoppingBag } from "lucide-react";

const PRODUCTS = [
  { name: "Empanada de pollo", price: "75.00", qty: 2 },
  { name: "Empanada de res", price: "75.00", qty: 1 },
  { name: "Quipe de res", price: "80.00", qty: 0 },
  { name: "Jugo natural", price: "60.00", qty: 1 },
];

/** Dibujo de la pantalla de ventas, con datos inventados de ejemplo. No es interactivo. */
export function ProductMockup() {
  return (
    <figure role="img" aria-label="Ejemplo de la pantalla de ventas de Ordina: productos, detalle de la venta y total." className="brand-band rounded-panel p-3 sm:p-5">
      <div aria-hidden className="grid gap-3 rounded-card bg-pos-bg p-3 sm:grid-cols-[minmax(0,1fr)_13rem] sm:p-4">
        <div className="min-w-0">
          <p className="mb-2.5 flex items-center gap-2 text-sm font-bold text-pos-ink">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-pos-brand text-white">
              <ShoppingBag className="h-4 w-4" />
            </span>
            Ventas
            <span className="ml-auto rounded-full bg-pos-card px-2.5 py-0.5 text-xs font-semibold text-pos-slate">Ejemplo</span>
          </p>
          <div className="grid grid-cols-2 gap-2">
            {PRODUCTS.map((p) => (
              <div key={p.name} className={`rounded-xl border bg-pos-card p-2.5 ${p.qty ? "border-pos-brand" : "border-pos-edge"}`}>
                <p className="truncate text-xs font-semibold text-pos-ink">{p.name}</p>
                <p className="mt-1.5 text-sm font-bold text-pos-brand-ink tabular-nums">RD$ {p.price}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2 rounded-xl border border-pos-edge bg-pos-card p-3 text-xs">
          <p className="font-bold text-pos-ink">Detalle de venta</p>
          {PRODUCTS.filter((p) => p.qty).map((p) => (
            <p key={p.name} className="flex justify-between gap-2 text-pos-slate">
              <span className="truncate">
                {p.qty} × {p.name}
              </span>
              <span className="tabular-nums">{(p.qty * Number(p.price)).toFixed(2)}</span>
            </p>
          ))}
          <p className="mt-auto flex items-baseline justify-between border-t border-pos-line pt-2 text-pos-slate">
            Total <span className="text-lg font-bold text-pos-ink tabular-nums">RD$ 285.00</span>
          </p>
          <span className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-pos-brand font-semibold text-white">
            <Check className="h-3.5 w-3.5" strokeWidth={3} /> Confirmar venta
          </span>
        </div>
      </div>
    </figure>
  );
}
