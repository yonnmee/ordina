import { Check, Minus } from "lucide-react";
import Link from "next/link";
import { planPrice, PLANS } from "@/lib/plans";
import { cx } from "../base";

const CONTAINER = "mx-auto w-full max-w-6xl px-4 sm:px-6";

export function PlansSection() {
  return (
    <section id="planes" aria-labelledby="titulo-planes" className="scroll-mt-16">
      <div className="brand-band py-14 sm:py-20">
        <div className={CONTAINER}>
          <h2 id="titulo-planes" className="text-center text-(length:--text-title) leading-tight font-bold tracking-[-0.02em] text-balance text-white">
            Tres planes, según tu negocio
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-base text-white/90">Precios al mes en pesos dominicanos, más ITBIS.</p>

          <ul className="mt-10 grid items-stretch gap-6 lg:grid-cols-3 lg:gap-4">
            {PLANS.map((plan, i) => (
              <li
                key={plan.name}
                className={cx("relative flex flex-col rounded-panel bg-pos-card p-6 transition-[translate,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-float", plan.recommended ? "ring-4 ring-pos-cyan lg:-my-4 lg:py-10" : "")}
              >
                {plan.recommended && (
                  <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-pos-navy px-4 py-1 text-[0.8125rem] font-bold whitespace-nowrap text-white">Recomendado</span>
                )}
                <h3 className="text-xl font-bold text-pos-ink">{plan.name}</h3>
                <p className="mt-1 text-sm text-pos-slate lg:min-h-10">{plan.audience}</p>
                <p className="mt-5 flex flex-wrap items-baseline gap-x-2 text-pos-ink">
                  <span className="text-4xl font-bold tracking-[-0.02em] whitespace-nowrap tabular-nums">{planPrice(plan)}</span>
                  <span className="text-sm font-semibold text-pos-slate">al mes + ITBIS</span>
                </p>
                <Link
                  href="/register"
                  className={cx(
                    "mt-5 flex h-12 items-center justify-center rounded-xl text-base font-semibold transition-colors",
                    plan.recommended ? "bg-pos-brand text-white hover:bg-pos-brand-hover" : "bg-pos-brand-soft text-pos-brand-ink hover:bg-pos-brand-soft-hover",
                  )}
                >
                  Crear cuenta
                </Link>
                <p className="mt-6 text-sm font-bold text-pos-ink">{i === 0 ? "Incluye:" : `Todo lo de ${PLANS[i - 1].name}, más:`}</p>
                <ul className="mt-3 flex flex-col gap-2.5">
                  {plan.includes.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-sm text-pos-slate">
                      <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-pos-brand" strokeWidth={2.8} />
                      {item}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className={cx(CONTAINER, "pt-14 sm:pt-20")}>
        <h3 className="text-xl font-bold text-pos-ink sm:text-2xl">Compara los planes</h3>
        <div className="mt-5 overflow-hidden rounded-card border border-pos-edge">
          <table className="w-full table-fixed border-collapse text-[0.8125rem] sm:text-sm">
            <thead>
              <tr>
                <th scope="col" className="w-[40%] px-3 py-3 text-left font-bold sm:w-1/2 sm:px-5">
                  Función
                </th>
                {PLANS.map((p) => (
                  <th key={p.name} scope="col" className={cx("px-1 py-3 text-center font-bold", p.recommended && "bg-pos-brand-soft text-pos-brand-ink")}>
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PLANS.flatMap((plan, from) =>
                plan.includes.map((item) => (
                  <tr key={item} className="border-t border-pos-line">
                    <th scope="row" className="px-3 py-3 text-left font-medium text-pos-slate sm:px-5">
                      {item}
                    </th>
                    {PLANS.map((p, k) => (
                      <td key={p.name} className={cx("px-1 py-3 text-center", p.recommended && "bg-pos-brand-soft")}>
                        {k >= from ? (
                          <Check role="img" aria-label="Incluido" className="mx-auto h-5 w-5 text-pos-brand" strokeWidth={2.8} />
                        ) : (
                          <Minus role="img" aria-label="No incluido" className="mx-auto h-4 w-4 text-pos-muted" />
                        )}
                      </td>
                    ))}
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
