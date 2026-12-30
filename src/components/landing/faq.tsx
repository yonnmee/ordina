import { ChevronDown } from "lucide-react";

const QUESTIONS = [
  { q: "¿Tengo que instalar algo?", a: "No. Ordina se usa desde el navegador del teléfono, la tableta o la computadora, con internet." },
  {
    q: "¿Cómo se paga el plan?",
    a: "Ordina todavía no cobra en línea: para crear la cuenta no se pide tarjeta ni se hace ningún cargo automático.",
  },
  {
    q: "¿Puedo dar comprobantes fiscales?",
    a: "El plan Fiscal es para emitir comprobantes NCF y preparar los reportes 606, 607 y 608. Necesitas tus secuencias autorizadas por la DGII y conviene que tu contador revise los reportes. La facturación electrónica e-CF todavía no ha pasado la certificación de la DGII, así que no la ofrecemos.",
  },
  { q: "¿Tengo que escribir todo mi catálogo a mano?", a: "No necesariamente. Con el plan Negocio puedes subir una foto o un PDF de tu menú o lista de precios, revisar lo que se leyó y guardarlo." },
  { q: "¿Qué pasa si me equivoco en una venta o un gasto?", a: "Se anula escribiendo el motivo. No se borra: queda marcado como anulado y sale de los totales." },
];

export function Faq() {
  return (
    <section id="preguntas" aria-labelledby="titulo-preguntas" className="mx-auto w-full max-w-3xl scroll-mt-16 px-4 py-14 sm:px-6 sm:py-20">
      <h2 id="titulo-preguntas" className="text-center text-(length:--text-title) leading-tight font-bold tracking-[-0.02em] text-pos-ink">
        Preguntas frecuentes
      </h2>
      <div className="mt-8 flex flex-col gap-3">
        {QUESTIONS.map(({ q, a }) => (
          <details key={q} className="faq-item group rounded-card border border-pos-edge bg-pos-card open:border-pos-field">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-card px-5 py-3 font-semibold text-pos-ink [&::-webkit-details-marker]:hidden">
              {q}
              <ChevronDown aria-hidden className="h-5 w-5 shrink-0 text-pos-brand transition-transform group-open:rotate-180" />
            </summary>
            <p className="px-5 pb-5 text-[0.9375rem] leading-relaxed text-pos-slate">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
