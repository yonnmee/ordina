"use client";

import { Check, Minus, ShoppingBag } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, cx, Segmented } from "../ui";
import { lessMotion, useRollingNumber } from "../motion";
import { rd, useDemoSales } from "./demo-sales";

const PRODUCTS = [
  { id: "pollo", name: "Empanada de pollo", price: 75_00 },
  { id: "res", name: "Empanada de res", price: 75_00 },
  { id: "quipe", name: "Quipe de res", price: 80_00 },
  { id: "jugo", name: "Jugo natural", price: 60_00 },
];
/** Lo que se agrega solo al abrir la página, para mostrar cómo funciona. Se detiene al primer toque. */
const OPENING = ["pollo", "pollo", "jugo"];

type Method = "cash" | "transfer";
type Cart = Record<string, number>;
type Receipt = { number: number; lines: { name: string; qty: number; amount: number }[]; total: number; method: Method };

/** Caja de ejemplo: se tocan productos, se cobra y sale el recibo. Todo pasa en la página; no guarda nada. */
export function RegisterDemo() {
  const sales = useDemoSales();
  const [cart, setCart] = useState<Cart>({});
  const [method, setMethod] = useState<Method>("cash");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const touched = useRef(false);

  const change = (id: string, by: number) => {
    setReceipt(null);
    setCart((c) => ({ ...c, [id]: Math.min(99, Math.max(0, (c[id] ?? 0) + by)) }));
  };

  useEffect(() => {
    if (lessMotion()) {
      setCart({ pollo: 2, jugo: 1 });
      return;
    }
    const timers = OPENING.map((id, i) => setTimeout(() => !touched.current && change(id, 1), 700 + i * 550));
    return () => timers.forEach(clearTimeout);
  }, []);

  const lines = PRODUCTS.filter((p) => cart[p.id]).map((p) => ({ id: p.id, name: p.name, qty: cart[p.id], amount: p.price * cart[p.id] }));
  const total = lines.reduce((sum, l) => sum + l.amount, 0);
  const shownTotal = useRollingNumber(total, 300) ?? 0;
  const shownSales = useRollingNumber(sales.total) ?? 0;

  function charge() {
    setReceipt({ number: sales.count + 1, lines, total, method });
    sales.add(total, method === "cash");
    setCart({});
  }

  return (
    <section
      aria-label="Caja de ejemplo: toca productos y cobra"
      className="brand-band min-w-0 rounded-panel p-3 sm:p-5"
      onPointerDownCapture={() => (touched.current = true)}
      onKeyDownCapture={() => (touched.current = true)}
    >
      <div className="grid gap-3 rounded-card bg-pos-bg p-3 sm:grid-cols-[minmax(0,1fr)_15rem] sm:p-4">
        <div className="flex min-w-0 flex-col">
          <p className="mb-3 flex items-center gap-2 text-sm font-bold text-pos-ink">
            <span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-lg bg-pos-brand text-white">
              <ShoppingBag className="h-4 w-4" />
            </span>
            Pruébala: toca un producto
          </p>
          <div className="grid flex-1 grid-cols-2 gap-2.5">
            {PRODUCTS.map((p) => {
              const qty = cart[p.id] ?? 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-label={`Agregar ${p.name}, ${rd(p.price)}${qty ? `. Llevas ${qty}` : ""}`}
                  onClick={() => change(p.id, 1)}
                  className={cx(
                    "relative flex min-h-20 flex-col justify-between gap-2 rounded-xl border p-3 text-left transition-[border-color,box-shadow,background-color,scale] hover:border-pos-brand hover:shadow-hover active:scale-95",
                    qty ? "border-pos-brand bg-pos-brand-soft" : "border-pos-edge bg-pos-card",
                  )}
                >
                  <span className="text-[0.8125rem] leading-snug font-semibold text-pos-ink">{p.name}</span>
                  <span className="text-sm font-bold text-pos-brand-ink tabular-nums">{rd(p.price)}</span>
                  {qty > 0 && (
                    <span key={qty} aria-hidden className="anim-pop absolute -top-2 -right-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-pos-brand px-1.5 text-xs font-bold text-white tabular-nums">
                      {qty}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex min-h-80 min-w-0 flex-col gap-2.5 overflow-hidden rounded-xl border border-pos-edge bg-pos-card p-3.5 text-[0.8125rem]">
          {receipt ? (
            <PaidReceipt receipt={receipt} />
          ) : (
            <>
              <p className="font-bold text-pos-ink">Detalle de venta</p>
              {lines.length === 0 && <p className="py-3 text-pos-slate">Toca un producto para agregarlo.</p>}
              <ul className="flex flex-col">
                {lines.map((l) => (
                  <li key={l.id} className="anim-line flex items-center gap-1 text-pos-slate">
                    <button type="button" aria-label={`Quitar uno: ${l.name}`} onClick={() => change(l.id, -1)} className="-ml-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:text-pos-ink">
                      <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full bg-pos-fill">
                        <Minus className="h-3 w-3" strokeWidth={2.6} />
                      </span>
                    </button>
                    <span className="min-w-0 flex-1 leading-tight">
                      {l.qty} × {l.name}
                    </span>
                    <span className="tabular-nums">{(l.amount / 100).toFixed(2)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex flex-col gap-2.5">
                <Segmented
                  size="sm"
                  label="Forma de pago"
                  value={method}
                  onChange={setMethod}
                  options={[
                    { value: "cash", label: "Efectivo" },
                    { value: "transfer", label: "Transferencia" },
                  ]}
                />
                <p className="flex items-baseline justify-between border-t border-pos-line pt-2 text-pos-slate">
                  Total <span className="text-xl font-bold text-pos-ink tabular-nums">{rd(shownTotal)}</span>
                </p>
              </div>
            </>
          )}
          <Button variant="primary" size="lg" disabled={!receipt && total === 0} onClick={receipt ? () => setReceipt(null) : charge} className={cx("w-full shrink-0", receipt && "mt-auto")}>
            {receipt ? (
              "Hacer otra venta"
            ) : (
              <>
                <Check aria-hidden strokeWidth={3} /> Confirmar venta
              </>
            )}
          </Button>
        </div>
      </div>
      <p className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-1 text-sm text-white">
        <span>{sales.count === 0 ? "Ejemplo: nada de esto se guarda" : `Tu turno de ejemplo: ${sales.count} ${sales.count === 1 ? "venta" : "ventas"}`}</span>
        <span className="font-bold tabular-nums">{rd(shownSales)}</span>
      </p>
    </section>
  );
}

function PaidReceipt({ receipt }: { receipt: Receipt }) {
  return (
    <div role="status" className="flex flex-col gap-2.5">
      <p className="flex items-center gap-2 font-bold text-pos-ok-ink">
        <span aria-hidden className="anim-pop flex h-6 w-6 items-center justify-center rounded-full bg-pos-ok-solid text-white">
          <Check className="h-3.5 w-3.5" strokeWidth={3.2} />
        </span>
        Venta registrada
      </p>
      {/* El recibo sale como de la impresora: de arriba hacia abajo. */}
      <div key={receipt.number} className="anim-print rounded-lg bg-pos-soft p-3 text-pos-slate">
        <p className="flex justify-between gap-2 font-semibold text-pos-ink">
          <span>Venta {receipt.number}</span>
          <span>{receipt.method === "cash" ? "Efectivo" : "Transferencia"}</span>
        </p>
        <ul className="mt-2 flex flex-col gap-1 border-y border-dashed border-pos-field py-2">
          {receipt.lines.map((l) => (
            <li key={l.name} className="flex justify-between gap-2">
              <span>
                {l.qty} × {l.name}
              </span>
              <span className="tabular-nums">{(l.amount / 100).toFixed(2)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex justify-between gap-2 font-bold text-pos-ink">
          Total <span className="tabular-nums">{rd(receipt.total)}</span>
        </p>
      </div>
    </div>
  );
}
