import { Check } from "lucide-react";
import { planPrice, PLANS } from "@/lib/plans";
import { cx } from "../base";
import { ContactButton } from "./contact-dialog";
import { BTN_LG, FLOAT, GHOST, H2, LEAD, NUM, PRIMARY, Soon, Tag, WRAP } from "./pieces";
import { PlansTable } from "./plans-table";

export function PlansSection() {
  return (
    <section id="planes" aria-labelledby="titulo-planes" className="scroll-mt-18 py-20 sm:py-28">
      <div className={WRAP}>
        <div className="mx-auto max-w-[42rem] text-center">
          <h2 id="titulo-planes" className={H2}>4 planes, uno para cada etapa de tu negocio.</h2>
          <p className={LEAD}>Sin contratos forzosos. Cambia o escala de plan cuando lo necesites.</p>
        </div>

        <ul className="mt-12 grid items-stretch gap-5 md:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((plan) => (
            <li key={plan.name} className={cx("flex flex-col items-start rounded-3xl border bg-white p-6", plan.recommended ? cx("border-pos-brand ring-1 ring-pos-brand", FLOAT) : "border-slate-200")}>
              <Tag tone={plan.recommended ? "sky" : "slate"}>{plan.tag}</Tag>
              <h3 className="mt-3 text-[1.5rem] leading-8 font-extrabold tracking-tight">{plan.name}</h3>
              <p className="mt-3 leading-relaxed text-pretty text-slate-600 xl:min-h-20">{plan.audience}</p>
              {plan.monthly_cents === null ? (
                <p className="mt-5 text-[1.375rem] leading-10 font-bold tracking-tight">Habla con nosotros</p>
              ) : (
                <p className="mt-5 flex items-baseline gap-1.5">
                  <span className={cx(NUM, "text-[1.75rem] leading-10 font-bold")}>{planPrice(plan.monthly_cents)}</span>
                  <span className="text-slate-600">/ mes</span>
                </p>
              )}
              <ul className="mt-6 mb-8 grid gap-3 text-[0.9375rem] leading-snug">
                {plan.includes.map((item) => (
                  <li key={item.text} className="flex gap-2.5">
                    <Check aria-hidden className="mt-px size-4.5 shrink-0 text-pos-brand" strokeWidth={2.6} />
                    <span>
                      {item.text}
                      {typeof item.soon === "string" && `. ${item.soon}:`} {item.soon && <Soon />}
                    </span>
                  </li>
                ))}
              </ul>
              <ContactButton
                request={plan.monthly_cents === null ? { mode: "contact", topic: "Cotizar a la medida" } : { mode: "trial", plan: plan.name }}
                className={cx(BTN_LG, plan.recommended ? PRIMARY : GHOST, "mt-auto w-full")}
              >
                {plan.action}
              </ContactButton>
            </li>
          ))}
        </ul>

        <PlansTable />
      </div>
    </section>
  );
}
