"use client";

import { X } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { PLANS } from "@/lib/plans";
import { SUPPORT_WHATSAPP } from "@/lib/support";
import { cx } from "../base";
import { BTN_LG, FLOAT, GHOST, NUM, PRIMARY, WhatsAppIcon } from "./pieces";

const TOPICS = ["Información general", "Cotizar a la medida", "Migración desde Excel", "Soporte", "Términos y condiciones", "Política de privacidad"] as const;
const UNDECIDED = "Aún no lo sé";

export type ContactRequest = { mode: "trial"; plan?: string } | { mode: "contact"; topic?: (typeof TOPICS)[number] };

const COPY = {
  trial: { title: "Agenda tu prueba", text: "Cuéntanos de tu negocio y te confirmamos el día y la hora por WhatsApp.", send: "Agendar por WhatsApp" },
  contact: { title: "Contáctanos", text: "Escríbenos tu pregunta y te respondemos por WhatsApp.", send: "Enviar por WhatsApp" },
};

const OpenContact = createContext<(request: ContactRequest) => void>(() => {});

/** Guarda la ventana de prueba y contacto; la abre cualquier <ContactButton> que esté adentro. */
export function ContactDialog({ children }: { children: ReactNode }) {
  // `key` cambia en cada apertura para empezar sin errores ni datos de la vez anterior.
  const [request, setRequest] = useState<(ContactRequest & { key: number }) | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!request || !d) return;
    if (!d.open) d.showModal();
    // showModal pone el foco en «Cerrar»; la persona viene a escribir.
    d.querySelector<HTMLInputElement>("[name=nombre]")?.focus();
  }, [request]);
  const close = () => ref.current?.close();

  return (
    <OpenContact value={(r) => setRequest({ ...r, key: Date.now() })}>
      {children}
      <dialog
        ref={ref}
        aria-labelledby="titulo-contacto"
        onClose={() => setRequest(null)}
        onMouseDown={(e) => {
          // El velo también es parte del <dialog>: se cierra solo si el toque cayó fuera de la tarjeta.
          const r = e.currentTarget.getBoundingClientRect();
          if (e.target === e.currentTarget && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) close();
        }}
        className={cx("m-auto max-h-[calc(100dvh-1.5rem)] w-[min(34rem,calc(100vw-1.5rem))] overflow-y-auto rounded-3xl bg-white p-6 text-slate-900 backdrop:bg-slate-900/50 backdrop:backdrop-blur-xs sm:p-8", FLOAT)}
      >
        {request && <ContactForm key={request.key} request={request} onClose={close} />}
      </dialog>
    </OpenContact>
  );
}

export function ContactButton({ request, className, children }: { request: ContactRequest; className?: string; children: ReactNode }) {
  const open = useContext(OpenContact);
  return (
    <button type="button" aria-haspopup="dialog" onClick={() => open(request)} className={className}>
      {children}
    </button>
  );
}

/** Día de hoy en la hora de la persona, como lo pide un campo de fecha. */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function message(mode: ContactRequest["mode"], data: FormData): string {
  const v = (name: string) => String(data.get(name) ?? "").trim();
  return mode === "trial"
    ? `Hola, quiero agendar una prueba de Ordina.\nNombre: ${v("nombre")}\nNegocio: ${v("negocio")}\nPlan: ${v("plan")}\nDía: ${v("dia").split("-").reverse().join("/")}, ${v("horario").toLowerCase()}`
    : `Hola, les escribo desde la página de Ordina.\nNombre: ${v("nombre")}\nTema: ${v("tema")}\n${v("mensaje")}`;
}

const FIELD = "min-h-12 w-full rounded-[0.75rem] border border-slate-300 bg-white px-3.5 py-2.5 text-[1rem] font-normal aria-invalid:border-red-600";

function ContactForm({ request, onClose }: { request: ContactRequest; onClose: () => void }) {
  const copy = COPY[request.mode];
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sent, setSent] = useState(false);

  /** Marca lo que falta y devuelve si se puede enviar. */
  function check(): boolean {
    const wrong = [...form.current!.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-error]")].filter((f) => !f.value.trim() || !f.validity.valid);
    setErrors(Object.fromEntries(wrong.map((f) => [f.name, f.dataset.error!])));
    wrong[0]?.focus();
    return wrong.length === 0;
  }

  const required = (name: string, error: string) => ({
    name,
    required: true,
    "data-error": error,
    "aria-invalid": !!errors[name] || undefined,
    "aria-describedby": errors[name] ? `error-${name}` : undefined,
    onInput: () => setErrors(({ [name]: _, ...rest }) => rest),
    className: FIELD,
  });
  const field = (label: string, name: string, input: ReactNode, wide?: boolean) => (
    <label className={cx("grid content-start gap-1.5 text-[0.9375rem] font-semibold", wide && "sm:col-span-2")}>
      {label}
      {input}
      {errors[name] && (
        <span id={`error-${name}`} className="text-[0.875rem] font-medium text-red-700">
          {errors[name]}
        </span>
      )}
    </label>
  );

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <h2 id="titulo-contacto" className="text-[1.5rem] leading-tight font-extrabold tracking-tight">
          {copy.title}
        </h2>
        <button type="button" aria-label="Cerrar ventana" onClick={onClose} className="-mt-1.5 -mr-2 grid size-11 shrink-0 place-items-center rounded-full hover:bg-slate-100">
          <X aria-hidden className="size-5" />
        </button>
      </div>

      {/* Sigue montado al enviar, para no perder lo escrito si la persona vuelve. */}
      <form
        ref={form}
        noValidate
        hidden={sent}
        onSubmit={(e) => {
          e.preventDefault();
          form.current!.querySelector<HTMLAnchorElement>("a[data-send]")!.click();
        }}
      >
        <p className="mt-2 leading-relaxed text-slate-600">{copy.text}</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {field("Tu nombre", "nombre", <input autoComplete="name" {...required("nombre", "Escribe tu nombre.")} />, true)}
          {request.mode === "trial" ? (
            <>
              {field("Nombre del negocio", "negocio", <input autoComplete="organization" {...required("negocio", "Escribe el nombre de tu negocio.")} />)}
              {field(
                "Plan que te interesa",
                "plan",
                <select name="plan" defaultValue={request.plan ?? UNDECIDED} className={cx(FIELD, "select-field")}>
                  {[UNDECIDED, ...PLANS.map((p) => p.name)].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>,
              )}
              {field("Día que prefieres", "dia", <input type="date" min={today()} {...required("dia", "Elige un día de hoy en adelante.")} />)}
              {field(
                "Horario",
                "horario",
                <select name="horario" className={cx(FIELD, "select-field")}>
                  <option>En la mañana</option>
                  <option>En la tarde</option>
                </select>,
              )}
            </>
          ) : (
            <>
              {field(
                "Tema",
                "tema",
                <select name="tema" defaultValue={request.topic ?? TOPICS[0]} className={cx(FIELD, "select-field")}>
                  {TOPICS.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>,
                true,
              )}
              {field("Mensaje", "mensaje", <textarea rows={4} {...required("mensaje", "Escribe tu mensaje.")} />, true)}
            </>
          )}
        </div>
        {/* Un enlace normal a WhatsApp: así ningún navegador lo bloquea como ventana emergente. */}
        <a
          data-send
          href={`https://wa.me/${SUPPORT_WHATSAPP.number}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => {
            if (!check()) return e.preventDefault();
            e.currentTarget.href = `https://wa.me/${SUPPORT_WHATSAPP.number}?text=${encodeURIComponent(message(request.mode, new FormData(form.current!)))}`;
            setTimeout(() => setSent(true));
          }}
          className={cx(BTN_LG, PRIMARY, "mt-6 w-full")}
        >
          <WhatsAppIcon /> {copy.send}
        </a>
        <button type="submit" hidden />
        <p className="mt-3 text-center text-[0.875rem] text-slate-600">Se abre WhatsApp con tu mensaje listo para enviar.</p>
      </form>

      {sent && (
        <div className="pt-4">
          <p role="status" className="text-[1.125rem] leading-relaxed">
            Falta un paso: toca enviar en WhatsApp para que recibamos tu mensaje.
          </p>
          <p className="mt-3 leading-relaxed text-slate-600">
            ¿No se abrió? Escríbenos al{" "}
            <a href={`https://wa.me/${SUPPORT_WHATSAPP.number}`} target="_blank" rel="noopener noreferrer" className={cx(NUM, "font-semibold text-pos-brand-hover underline")}>
              {SUPPORT_WHATSAPP.label}
            </a>
            .
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button type="button" autoFocus onClick={() => setSent(false)} className={cx(BTN_LG, GHOST)}>
              Cambiar mis datos
            </button>
            <button type="button" onClick={onClose} className={cx(BTN_LG, PRIMARY)}>
              Cerrar
            </button>
          </div>
        </div>
      )}
    </>
  );
}
