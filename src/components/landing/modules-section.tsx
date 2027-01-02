import { ArrowRight, Banknote, FileText, LockKeyhole, Wallet } from "lucide-react";
import { planPrice, PLANS } from "@/lib/plans";
import { cx } from "../base";
import { FLOAT, H2, LIFT, NUM, Soon, Tag, WRAP } from "./pieces";

const CARD =
  "relative flex scroll-mt-26 flex-col overflow-hidden rounded-3xl border p-6 sm:p-7 [&_h3]:text-[1.25rem] [&_h3]:leading-7 [&_h3]:font-bold [&_h3]:tracking-tight [&_h3]:text-balance [&_h3+p]:mt-2 [&_h3+p]:leading-relaxed [&_h3+p]:text-pretty [&_h3+p]:text-slate-600";
const WHITE = "border-slate-200 bg-white";
const SCENE = "mt-6 flex grow flex-col justify-end";
const NOTE = "mt-3 flex flex-wrap items-center gap-2 text-slate-600";

const WEEK: [string, number][] = [["lun", 26], ["mar", 32], ["mié", 29], ["jue", 38], ["vie", 54], ["sáb", 43]];
const STEPS = [
  { label: "Apertura", icon: Wallet },
  { label: "Arqueo", icon: Banknote },
  { label: "Cierre", icon: LockKeyhole },
];
const TOP_PRICE = Math.max(...PLANS.map((p) => p.monthly_cents ?? 0));

/** «Explora el producto»: seis tarjetas, cada una con un dibujo de lo que hace. */
export function ModulesSection() {
  return (
    <section id="producto" aria-labelledby="titulo-producto" className="scroll-mt-18 bg-slate-50 py-20 sm:py-28">
      <div className={WRAP}>
        <h2 id="titulo-producto" className={cx(H2, "max-w-[38rem]")}>Todo lo que tu negocio necesita, en módulos claros.</h2>

        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-6">
          <article className={cx(CARD, WHITE, "lg:col-span-2")}>
            <h3>Planes y precios</h3>
            <p>4 opciones flexibles desde emprendedores hasta empresas con múltiples turnos.</p>
            <div className={SCENE}>
              <div aria-hidden className="grid h-36 grid-cols-4 gap-2 text-center text-[0.875rem] leading-5 font-semibold">
                {PLANS.map((p) => (
                  <span key={p.name} className="flex flex-col justify-end gap-2">
                    {p.monthly_cents === null ? (
                      <><i className="grow rounded-[0.5rem] border-2 border-dashed border-pos-brand/50" />Cotiza</>
                    ) : (
                      <>
                        <span className="flex grow items-end"><i className={cx("w-full rounded-[0.5rem]", p.recommended ? "bg-pos-brand" : "bg-sky-200")} style={{ height: `${(p.monthly_cents / TOP_PRICE) * 100}%` }} /></span>
                        <span className={NUM}>{planPrice(p.monthly_cents).replace("RD$ ", "")}</span>
                      </>
                    )}
                  </span>
                ))}
              </div>
              <a href="#comparar" className="mt-4 inline-flex min-h-11 items-center self-start font-bold text-pos-brand-hover hover:underline">Comparar los 4 planes</a>
            </div>
          </article>

          <article id="ecf" className={cx(CARD, WHITE, "lg:col-span-4")}>
            <div className="grid grow gap-6 sm:grid-cols-2 sm:gap-8 md:grid-cols-1 lg:grid-cols-2">
              <div className="flex flex-col">
                <h3>Facturación electrónica (e-CF)</h3>
                <p>Comprobantes fiscales NCF y exportación automática de 606, 607 y 608.</p>
                <p className={NOTE}>e-CF integrados con la DGII <Soon /></p>
                <div className="mt-6 flex flex-wrap gap-2 lg:mt-auto lg:pt-6">
                  {["606.txt", "607.txt", "608.txt"].map((f) => (
                    <span key={f} className={cx(NUM, "flex items-center gap-2 rounded-[0.75rem] bg-sky-100 px-3 py-2 text-[0.875rem] leading-5 font-semibold text-sky-700")}>
                      <FileText aria-hidden className="size-4" />
                      {f}
                    </span>
                  ))}
                </div>
              </div>
              <div aria-hidden className={cx("-mb-7 self-end rounded-t-2xl border border-b-0 border-slate-200 bg-white p-5", FLOAT)}>
                <p className="font-bold">Factura de crédito fiscal</p>
                <p className={cx(NUM, "mt-0.5 text-[0.875rem] text-slate-600")}>NCF B0100000142</p>
                <div className="mt-4 grid gap-2 text-[0.875rem] leading-5 [&>p]:flex [&>p]:justify-between">
                  <p><span className="text-slate-600">Cliente</span>Colmado La Fe</p>
                  <p><span className="text-slate-600">Pago</span>Transferencia</p>
                  <p className="border-t border-slate-200 pt-3"><span className="text-slate-600">Subtotal</span><span className={NUM}>2,745.76</span></p>
                  <p><span className="text-slate-600">ITBIS 18%</span><span className={NUM}>494.24</span></p>
                  <p className="border-t border-slate-200 pt-3 text-[1.125rem] leading-7 font-bold">Total<span className={NUM}>RD$ 3,240.00</span></p>
                </div>
              </div>
            </div>
          </article>

          <article id="ia" className={cx(CARD, "border-pos-brand/25 bg-sky-100 md:col-span-2 lg:col-span-4")}>
            <div className="grid grow gap-6 sm:grid-cols-2 sm:gap-8">
              <div>
                <div className="mb-3"><Tag tone="white">Nuevo</Tag></div>
                <h3>IA y Asistente Inteligente</h3>
                <p>Escanea facturas de gastos con cámara (OCR).</p>
                <div className="mt-4 mb-1.5"><Soon onSky /></div>
                <p className="leading-relaxed text-pretty text-slate-600">Analiza tus ventas con lenguaje natural y conecta tus datos con asistentes IA.</p>
              </div>
              <div aria-hidden className="flex flex-col justify-end gap-3">
                <p className="ml-8 self-end rounded-2xl rounded-br-md bg-pos-brand px-4 py-3 font-medium text-white">¿Qué día vendí más esta semana?</p>
                <div className={cx("mr-4 rounded-2xl rounded-bl-md bg-white p-4", LIFT)}>
                  <p>El viernes, con <b className={NUM}>RD$ 61,300</b>.</p>
                  <div className="mt-3 grid h-20 grid-cols-6 gap-2 text-center text-[0.8125rem] leading-5 text-slate-600">
                    {WEEK.map(([day, h]) => (
                      <span key={day} className={cx("grid content-end gap-1", day === "vie" && "font-bold text-slate-900")}>
                        <i className={cx("rounded-md", day === "vie" ? "bg-pos-brand" : "bg-sky-200")} style={{ height: h }} />
                        {day}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </article>

          <article className={cx(CARD, WHITE, "lg:col-span-2")}>
            <h3>App Web y Móvil</h3>
            <p>Vende desde computadora, tablet o celular sin instalar programas pesados.</p>
            <div className={SCENE}>
              <div aria-hidden className="flex h-32 items-end justify-center gap-3 *:*:rounded *:rounded-[0.75rem] *:border-4 *:border-slate-900 *:bg-white *:p-1.5">
                <div className="grid h-25 flex-1 grid-cols-[1.25rem_1fr] grid-rows-2 gap-1.5"><i className="row-span-2 bg-sky-100" /><i className="bg-pos-brand" /><i className="bg-slate-200" /></div>
                <div className="grid h-24 w-16 grid-rows-[1fr_2fr] gap-1.5"><i className="bg-pos-brand" /><i className="bg-slate-200" /></div>
                <div className="grid h-20 w-11 grid-rows-[2fr_1fr] gap-1"><i className="bg-slate-200" /><i className="bg-pos-brand" /></div>
              </div>
            </div>
          </article>

          <article className={cx(CARD, WHITE, "lg:col-span-3")}>
            <h3>Control de Turnos y Caja</h3>
            <p>Apertura, arqueo y cierre de caja separando efectivo, transferencias y tarjetas.</p>
            <p className={NOTE}>Cierre de caja ciega <Soon /></p>
            <div className={SCENE}>
              <ol aria-label="Pasos de un turno" className="grid grid-cols-3 text-[0.9375rem] font-semibold">
                {STEPS.map(({ label, icon: Icon }, i) => (
                  <li key={label} className="relative">
                    {i < STEPS.length - 1 && <i className="absolute inset-x-0 top-5 h-0.5 bg-sky-200" />}
                    <span className="relative grid size-10 place-items-center rounded-full bg-pos-brand text-white"><Icon aria-hidden className="size-5" /></span>
                    <span className="mt-2 block">{label}</span>
                  </li>
                ))}
              </ol>
            </div>
          </article>

          <article id="migracion" className={cx(CARD, WHITE, "md:col-span-2 lg:col-span-3")}>
            <h3>Capacitación y Migración</h3>
            <p>Capacitamos a tu equipo sin costo adicional.</p>
            <p className={NOTE}>Subir tu catálogo desde Excel <Soon /></p>
            <div className={SCENE}>
              <div aria-hidden className="grid items-center gap-3 text-[0.875rem] leading-5 min-[22rem]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
                <div className={cx(NUM, "divide-y divide-slate-200 rounded-[0.75rem] border border-slate-200 *:flex *:justify-between *:px-3 *:py-2")}>
                  <p>Café<span>350</span></p>
                  <p>Arroz<span>425</span></p>
                </div>
                <ArrowRight className="hidden size-5 text-pos-brand min-[22rem]:block" />
                <div className="grid gap-2 *:flex *:justify-between *:rounded-[0.75rem] *:bg-sky-100 *:px-3 *:py-2 *:font-semibold">
                  <p>Café<span className={NUM}>350.00</span></p>
                  <p>Arroz<span className={NUM}>425.00</span></p>
                </div>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
