"use client";

import { Camera, Check, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { cx } from "../base";
import { Button } from "../ui";
import { lessMotion } from "../motion";
import { rd } from "./demo-sales";

const ITEMS = [
  { name: "Harina 25 lb", cents: 950_00 },
  { name: "Aceite 1 galón", cents: 625_00 },
  { name: "Queso 5 lb", cents: 1_100_00 },
];

type Step = "photo" | "reading" | "review" | "saved";

/** Lectura de ejemplo: la factura se lee, se marca lo que va y se guarda. No usa la cámara ni sube nada. */
export function ScanDemo() {
  const [step, setStep] = useState<Step>("photo");
  const [picked, setPicked] = useState(() => ITEMS.map(() => true));
  const count = picked.filter(Boolean).length;
  const read = step === "review" || step === "saved";

  useEffect(() => {
    if (step !== "reading") return;
    const t = setTimeout(() => setStep("review"), lessMotion() ? 0 : 1500);
    return () => clearTimeout(t);
  }, [step]);

  return (
    <div className="mt-auto flex flex-col gap-3 rounded-card border border-pos-edge bg-pos-card p-4 text-sm">
      <div className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-3 min-[360px]:grid-cols-[6.5rem_minmax(0,1fr)] min-[360px]:gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
        <div aria-hidden className="relative -rotate-2 overflow-hidden rounded-md border border-pos-field bg-white p-2.5 text-[0.625rem] leading-relaxed text-pos-navy-2 shadow-card">
          <p className="border-b border-dashed border-pos-field pb-1 font-bold">Factura</p>
          {ITEMS.map((i) => (
            <p key={i.name} className="mt-1.5">
              {i.name}
              <span className="block text-right tabular-nums">{rd(i.cents).slice(4)}</span>
            </p>
          ))}
          {step === "reading" && <span className="anim-scan absolute inset-x-0 top-0 h-10 border-b-2 border-pos-brand bg-linear-to-b from-transparent to-pos-brand/25" />}
        </div>
        <ul aria-label="Lo que se leyó de la factura" className="flex min-w-0 flex-col divide-y divide-pos-line">
          {ITEMS.map((item, i) => (
            <li key={item.name} className="flex min-h-12 items-center">
              {read ? (
                <label className="anim-line flex min-h-12 w-full cursor-pointer items-center gap-2.5" style={{ animationDelay: `${i * 110}ms` }}>
                  <input
                    type="checkbox"
                    checked={picked[i]}
                    disabled={step === "saved"}
                    onChange={() => setPicked((p) => p.map((v, k) => (k === i ? !v : v)))}
                    className="h-5 w-5 shrink-0 accent-pos-brand"
                  />
                  <span className={cx("min-w-0 flex-1 leading-tight transition-colors", picked[i] ? "text-pos-ink" : "text-pos-muted line-through")}>
                    {item.name}
                    <span className="block font-semibold whitespace-nowrap tabular-nums">{rd(item.cents)}</span>
                  </span>
                </label>
              ) : (
                <span aria-hidden className={cx("h-3 rounded-full bg-pos-fill", ["w-4/5", "w-3/5", "w-2/3"][i], step === "reading" && "animate-pulse")} />
              )}
            </li>
          ))}
        </ul>
      </div>
      {step === "saved" ? (
        <div className="flex min-h-11 items-center justify-between gap-2 sm:min-h-10">
          <p role="status" className="flex items-center gap-2 font-semibold text-pos-ok-ink">
            <Check aria-hidden className="anim-pop h-5 w-5" strokeWidth={3} />
            {count === 1 ? "1 insumo guardado" : `${count} insumos guardados`}
          </p>
          <Button
            variant="ghost"
            onClick={() => {
              setPicked(ITEMS.map(() => true));
              setStep("photo");
            }}
          >
            <RotateCcw aria-hidden /> Repetir
          </Button>
        </div>
      ) : (
        <Button variant="primary" disabled={step === "reading" || (step === "review" && count === 0)} onClick={() => setStep(step === "photo" ? "reading" : "saved")}>
          {step === "photo" && (
            <>
              <Camera aria-hidden /> Leer esta factura
            </>
          )}
          {step === "reading" && "Leyendo…"}
          {step === "review" && (count === 0 ? "Marca lo que quieres guardar" : count === 1 ? "Guardar 1 insumo" : `Guardar ${count} insumos`)}
        </Button>
      )}
    </div>
  );
}
