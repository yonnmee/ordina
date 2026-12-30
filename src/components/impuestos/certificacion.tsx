"use client";

import { ArrowLeft, Check, ChevronDown, CircleQuestionMark, ExternalLink, Hash, MessageCircle, Send, ShieldCheck, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { api } from "@/lib/client";
import { AUTO_STEPS, DGII_STEPS, type DgiiProgress, type DgiiStep } from "@/lib/dgii-steps";
import { SUPPORT_WHATSAPP } from "@/lib/support";
import { useBusiness } from "../business-context";
import { Alert, Button, Card, cx, Empty, linkButtonClass } from "../ui";
import { updateApi, useApi } from "../use-api";

const URL_PROGRESS = "/api/fiscal/onboarding";
const OFICINA_VIRTUAL = "https://dgii.gov.do/";
const CONFIG = "/impuestos#configuracion";

const SECONDARY =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-pos-field bg-pos-card px-5 py-2 text-center text-sm font-semibold text-pos-ink transition-colors hover:border-pos-brand hover:text-pos-brand-ink";

function External({ href, children, className }: { href: string; children: ReactNode; className: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}

const Support = ({ children = "Escribir a soporte" }: { children?: ReactNode }) => (
  <External href={SUPPORT_WHATSAPP.url} className={linkButtonClass}>
    <MessageCircle aria-hidden className="h-4 w-4 shrink-0" /> {children}
  </External>
);

const OficinaVirtual = () => (
  <External href={OFICINA_VIRTUAL} className={SECONDARY}>
    Ir a la DGII <ExternalLink aria-hidden className="h-4 w-4 shrink-0" />
    <span className="sr-only">(se abre en otra pestaña)</span>
  </External>
);

type Step = { title: string; where: string; badge: LucideIcon | number; body: ReactNode; actions?: ReactNode };

const STEPS: Record<DgiiStep, Step> = {
  certificado: {
    title: "Certificado digital",
    where: "En Ordina",
    badge: ShieldCheck,
    body: (
      <>
        <p>Es la firma electrónica con la que se firman tus facturas. Es un archivo .p12, de persona física, a nombre de quien va a firmar. Lo emite una entidad autorizada por INDOTEL.</p>
        <p>Antes de subirlo tienes que guardar los datos fiscales del negocio.</p>
      </>
    ),
    actions: (
      <Link href={CONFIG} className={linkButtonClass}>
        Subir certificado
      </Link>
    ),
  },
  solicitud: {
    title: "Solicitud de emisor",
    where: "Oficina Virtual de la DGII",
    badge: Send,
    body: (
      <>
        <p>Entra a la Oficina Virtual y envía la solicitud para ser emisor electrónico (formulario FI-GDF-016).</p>
        <p>La respuesta llega a tu buzón de la Oficina Virtual, con el acceso al portal de certificación.</p>
      </>
    ),
    actions: <OficinaVirtual />,
  },
  postulacion: {
    title: "Postulación",
    where: "Paso 1 del portal",
    badge: 1,
    body: (
      <>
        <p>En el portal de certificación, abre la postulación y llena los datos del software con el que vas a facturar. El portal te da un archivo XML: hay que firmarlo y volver a subirlo.</p>
        <p>Para los datos del software y la firma del archivo, escríbenos y te ayudamos.</p>
      </>
    ),
    actions: <Support />,
  },
  pruebas: {
    title: "Pruebas Simulación e-CF",
    where: "Paso 4 del portal",
    badge: 4,
    body: (
      <>
        <p>Aquí envías comprobantes de prueba. En Datos fiscales elige el modo Electrónico y el ambiente Certificación (CerteCF), y emite desde Ordina.</p>
        <p>Ordina maneja los tipos 31, 32, 33, 34, 41, 43, 44 y 45; el 46 y el 47 todavía no. Si el portal te pide uno de esos, escríbenos.</p>
      </>
    ),
    actions: (
      <Link href={CONFIG} className={linkButtonClass}>
        Ir a Datos fiscales
      </Link>
    ),
  },
  "url-produccion": {
    title: "URL Servicios Producción",
    where: "Paso 12 del portal",
    badge: 12,
    body: <p>El portal pide las direcciones de producción de tu sistema. Escríbenos y te las damos.</p>,
    actions: <Support />,
  },
  declaracion: {
    title: "Declaración jurada",
    where: "Paso 13 del portal",
    badge: 13,
    body: (
      <>
        <p>Genera el archivo de la declaración en el portal, fírmalo con tu certificado y envíalo.</p>
        <p>Para firmar el archivo, escríbenos y te ayudamos.</p>
      </>
    ),
    actions: <Support />,
  },
  autorizacion: {
    title: "Autorización",
    where: "Pasos 14 y 15 del portal",
    badge: 14,
    body: (
      <>
        <p>La DGII revisa lo que enviaste y autoriza tu negocio.</p>
        <p>Cuando recibas la autorización, entra a Datos fiscales y cambia el ambiente a Producción. Marcar este paso no cambia el ambiente.</p>
      </>
    ),
    actions: (
      <Link href={CONFIG} className={SECONDARY}>
        Ir a Datos fiscales
      </Link>
    ),
  },
  secuencias: {
    title: "Secuencias e-NCF",
    where: "Oficina Virtual",
    badge: Hash,
    body: <p>Pide tus comprobantes electrónicos en la Oficina Virtual y carga en Ordina los rangos que te aprueben.</p>,
    actions: (
      <>
        <Link href={CONFIG} className={linkButtonClass}>
          Cargar secuencias
        </Link>
        <OficinaVirtual />
      </>
    ),
  },
};

const AUTO_NOTE: Partial<Record<DgiiStep, string>> = {
  certificado: "Este paso lo marca Ordina cuando subes un certificado válido.",
  secuencias: "Este paso lo marca Ordina cuando hay una secuencia E de Producción vigente.",
};

/** CERTIFICACIÓN: los pasos para que la DGII autorice al negocio como emisor electrónico. */
export function CertificacionView() {
  const { canManage } = useBusiness();
  if (!canManage) return <Alert>Solo el dueño o un administrador puede ver la certificación del negocio.</Alert>;
  return <Manager />;
}

function Manager() {
  const { data, error } = useApi<DgiiProgress>(URL_PROGRESS);
  return (
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link
          href="/dashboard"
          aria-label="Volver a Inicio"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-pos-edge bg-pos-card text-pos-ink transition-colors hover:border-pos-brand hover:text-pos-link"
        >
          <ArrowLeft aria-hidden className="h-5 w-5" />
        </Link>
        <p className="min-w-0 text-sm text-pos-slate">Sigue estos pasos para que la DGII autorice tu negocio a emitir facturas electrónicas (e-CF).</p>
      </div>
      {!data ? (
        error ? (
          <Alert tone="error">{error}</Alert>
        ) : (
          <Card>
            <Empty>Cargando…</Empty>
          </Card>
        )
      ) : !data.available ? (
        <Alert tone="error">La facturación fiscal todavía no está activa en la base de datos.</Alert>
      ) : (
        <Steps progress={data} />
      )}
    </div>
  );
}

function Steps({ progress }: { progress: DgiiProgress }) {
  const { done, completed, total } = progress;
  // undefined: nadie ha tocado todavía, se abre el primer pendiente.
  const [chosen, setChosen] = useState<DgiiStep | null | undefined>(undefined);
  const [first] = useState(() => DGII_STEPS.find((s) => !done[s]) ?? null);
  const open = chosen === undefined ? first : chosen;
  const [busy, setBusy] = useState<DgiiStep | null>(null);
  const [failed, setFailed] = useState<{ step: DgiiStep; message: string } | null>(null);
  const percent = total ? Math.round((completed / total) * 100) : 0;

  async function mark(step: DgiiStep, value: boolean) {
    setChosen(step);
    setBusy(step);
    setFailed(null);
    try {
      const next = await api<DgiiProgress>(URL_PROGRESS, { method: "PUT", body: { step, done: value } });
      updateApi<DgiiProgress>(URL_PROGRESS, () => next);
    } catch (e) {
      setFailed({ step, message: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <section aria-label="Progreso" className="brand-band rounded-panel p-5 text-white shadow-card">
        <p className="text-xs font-semibold tracking-widest">PROGRESO</p>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-x-4">
          <p className="text-2xl font-bold tabular-nums">
            {completed} de {total} pasos hechos
          </p>
          <p className="text-2xl font-bold tabular-nums">{percent}%</p>
        </div>
        <div role="progressbar" aria-label="Pasos hechos" aria-valuemin={0} aria-valuemax={total} aria-valuenow={completed} className="mt-3 h-2.5 overflow-hidden rounded-full bg-white/30">
          <div className="h-full rounded-full bg-white transition-[width]" style={{ width: `${percent}%` }} />
        </div>
      </section>

      <ol className="flex flex-col gap-2">
        {DGII_STEPS.map((id) => {
          const s = STEPS[id];
          const isOpen = open === id;
          const isDone = done[id];
          const Badge = typeof s.badge === "number" ? null : s.badge;
          return (
            <li key={id}>
              <Card className={cx("overflow-hidden", isOpen && "border-pos-brand")}>
                <h2>
                  <button
                    type="button"
                    id={`paso-${id}`}
                    aria-expanded={isOpen}
                    aria-controls={`contenido-${id}`}
                    onClick={() => setChosen(isOpen ? null : id)}
                    className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-pos-soft focus-visible:-outline-offset-2"
                  >
                    <span aria-hidden className={cx("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums", isDone ? "bg-pos-ok-solid text-white" : "bg-pos-brand-soft text-pos-brand-ink")}>
                      {isDone ? <Check className="h-5 w-5" strokeWidth={2.6} /> : Badge ? <Badge className="h-5 w-5" /> : (s.badge as number)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[0.9375rem] leading-snug font-semibold text-pos-ink">{s.title}</span>
                      <span className="block text-[0.8125rem] font-normal text-pos-slate">{s.where}</span>
                      <span className="sr-only">{isDone ? "Hecho" : "Pendiente"}</span>
                    </span>
                    <ChevronDown aria-hidden className={cx("h-5 w-5 shrink-0 text-pos-slate transition-transform", isOpen && "rotate-180")} />
                  </button>
                </h2>
                <div id={`contenido-${id}`} role="region" aria-labelledby={`paso-${id}`} hidden={!isOpen} className="border-t border-pos-line p-4">
                  <div className="flex flex-col gap-3 text-sm text-pos-slate">
                    {s.body}
                    {s.actions && <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">{s.actions}</div>}
                    {AUTO_STEPS.includes(id) ? (
                      <p className={cx("rounded-xl px-3 py-2 text-[0.8125rem]", isDone ? "bg-pos-ok-soft text-pos-ok-ink" : "bg-pos-soft")}>
                        {isDone ? "Hecho. " : ""}
                        {AUTO_NOTE[id]}
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2 border-t border-pos-line pt-3 sm:items-start">
                        <Button type="button" variant={isDone ? "ghost" : "soft"} size="lg" className="w-full text-sm sm:w-auto" disabled={busy !== null} onClick={() => mark(id, !isDone)}>
                          {busy === id ? "Guardando…" : isDone ? "Marcar como pendiente" : "Ya lo hice"}
                        </Button>
                        {failed?.step === id && <Alert tone="error">{failed.message}</Alert>}
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            </li>
          );
        })}
      </ol>

      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <CircleQuestionMark aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-pos-link" />
          <div>
            <p className="text-sm font-semibold text-pos-ink">¿Necesitas ayuda?</p>
            <p className="text-[0.8125rem] text-pos-slate">Escríbenos y te orientamos con el paso en que estés.</p>
          </div>
        </div>
        <Support>Escribir por WhatsApp</Support>
      </Card>

      <Link href="/dashboard" className="mx-auto flex min-h-11 items-center px-4 text-sm font-semibold text-pos-link hover:text-pos-brand-ink">
        Continuar después
      </Link>
    </>
  );
}
