import { ChevronDown } from "lucide-react";
import { cx } from "../base";
import { ContactButton } from "./contact-dialog";
import { BTN_LG, GHOST, H2, LEAD, WRAP } from "./pieces";

const QUESTIONS = [
  {
    q: "¿Cómo funciona la prueba gratuita?",
    a: "Agendas el día y la hora que te convengan. Te mostramos Ordina con ejemplos de tu tipo de negocio, resolvemos tus dudas y te ayudamos a crear tu cuenta. No pedimos tarjeta ni hacemos cargos automáticos.",
  },
  {
    q: "¿Necesito comprar equipos especiales para usar Ordina?",
    a: "No. Ordina abre en el navegador del celular, la tablet o la computadora que ya tienes. Solo necesitas internet.",
  },
  // Cuando la DGII certifique a Ordina, cambia esta respuesta y quita los «Próximamente» del e-CF.
  { q: "¿Sirve para emitir e-CF de la DGII?", a: "Próximamente." },
  {
    q: "¿Puedo empezar en el plan Básico y pasar luego a Empresa?",
    a: "Sí. Cambias de plan cuando tu negocio lo necesite y conservas tus ventas, tu catálogo y tus reportes. No tienes que empezar de cero.",
  },
  {
    q: "¿Mis datos y el cuadre de mi caja están seguros?",
    a: "Cada negocio ve solo su información y cada persona entra con su propio usuario y permisos. Al entrar desde un dispositivo nuevo se pide un código, y las anulaciones y los cierres quedan registrados con el nombre de quien los hizo.",
  },
];

export function Faq() {
  return (
    <section id="preguntas" aria-labelledby="titulo-preguntas" className="scroll-mt-18 bg-slate-50 py-20 sm:py-28">
      <div className={cx(WRAP, "grid gap-10 lg:grid-cols-[1fr_1.7fr] lg:gap-16")}>
        <div>
          <h2 id="titulo-preguntas" className={H2}>Preguntas frecuentes</h2>
          <p className={LEAD}>¿Tienes otra duda? Escríbenos y te respondemos por WhatsApp.</p>
          <ContactButton request={{ mode: "contact" }} className={cx(BTN_LG, GHOST, "mt-6")}>Contáctanos</ContactButton>
        </div>
        <div className="divide-y divide-slate-200 self-start rounded-3xl border border-slate-200 bg-white px-5 sm:px-7">
          {QUESTIONS.map(({ q, a }, i) => (
            <details key={q} name="preguntas" open={i === 0} className="faq-item group">
              <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[1.125rem] leading-snug font-bold [&::-webkit-details-marker]:hidden">
                {q}
                <ChevronDown aria-hidden className="size-5 shrink-0 text-pos-brand transition-transform group-open:rotate-180" />
              </summary>
              <p className="pb-6 leading-relaxed text-pretty text-slate-600">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
