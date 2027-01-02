"use client";

import { ArrowLeftRight, Banknote, ChartColumn, CircleCheck, CreditCard, ReceiptText, ShoppingCart, Wallet, type LucideIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { cx } from "../base";
import { OrdinaLogo } from "../logo";
import { FLOAT, NUM } from "./pieces";

const ROW = "flex items-center justify-between gap-3 border-t border-slate-200 py-3 text-[0.9375rem] max-[23rem]:gap-2 max-[23rem]:text-[0.8125rem]";
const TITLE = cx(NUM, "mt-1 text-[1.75rem] leading-tight font-bold sm:text-[2.25rem]");

// Datos de ejemplo: las horas suman los RD$ 48,500 del día.
const HOURS: [string, number][] = [["8a", 3200], ["9a", 4850], ["10a", 6100], ["11a", 7450], ["12p", 9800], ["1p", 8300], ["2p", 5200], ["3p", 3600]];
const TOP = Math.max(...HOURS.map(([, v]) => v));

function Line({ name, note, lead, children }: { name: string; note?: string; lead?: ReactNode; children: ReactNode }) {
  return (
    <div className={ROW}>
      <span className="flex items-center gap-3">
        {lead}
        <span>
          <span className={cx(note && "font-semibold")}>{name}</span>
          {note && <span className="block text-[0.8125rem] text-slate-600">{note}</span>}
        </span>
      </span>
      {children}
    </div>
  );
}
const Amount = ({ children }: { children: string }) => <span className={cx(NUM, "font-semibold")}>RD$ {children}</span>;
const Dot = ({ color }: { color: string }) => <i className={cx("size-3 shrink-0 rounded-full", color)} />;
const Lead = ({ icon: Icon }: { icon: LucideIcon }) => <Icon aria-hidden className="size-5 shrink-0 text-pos-brand" />;

const VIEWS: { id: string; label: string; icon: LucideIcon; panel: ReactNode }[] = [
  {
    id: "ventas",
    label: "Ventas",
    icon: ShoppingCart,
    panel: (
      <>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-semibold text-slate-600">Ventas de hoy</p>
            <p className={TITLE}>RD$ 48,500.00</p>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-[0.875rem] leading-5 font-bold text-emerald-700">
            <i className="size-2 rounded-full bg-emerald-700" />
            Turno abierto
          </span>
        </div>
        <div role="img" aria-label="Ventas por hora: la más alta es a las 12 del mediodía, con RD$ 9,800" className="mt-6 grid h-40 grid-cols-8 items-end gap-2 sm:gap-3">
          {HOURS.map(([hour, v], i) => (
            <div key={hour} className="flex h-full flex-col justify-end gap-2 text-center text-[0.8125rem] leading-5 text-slate-600">
              <i className={cx("anim-rise block rounded-[0.5rem]", v === TOP ? "bg-pos-brand" : "bg-sky-200")} style={{ height: `${(v / TOP) * 82}%`, animationDelay: `${i * 50}ms` }} />
              {hour}
            </div>
          ))}
        </div>
        <div className="mt-5">
          <Line name="Ana Báez" note="Efectivo"><Amount>850.00</Amount></Line>
          <Line name="Colmado La Fe" note="Transferencia, NCF B0100000142"><Amount>3,240.00</Amount></Line>
        </div>
      </>
    ),
  },
  {
    id: "gastos",
    label: "Gastos",
    icon: ReceiptText,
    panel: (
      <>
        <p className="font-semibold text-slate-600">Gastos de hoy</p>
        <p className={TITLE}>RD$ 6,420.00</p>
        <div aria-hidden className="mt-6 mb-5 flex h-4 gap-1 overflow-hidden rounded-full">
          <i className="w-[61%] bg-pos-brand" />
          <i className="w-[20%] bg-sky-600" />
          <i className="w-[19%] bg-sky-300" />
        </div>
        <Line name="Mercancía" note="Factura leída con la cámara" lead={<Dot color="bg-pos-brand" />}><Amount>3,900.00</Amount></Line>
        <Line name="Servicios" note="Internet y luz" lead={<Dot color="bg-sky-600" />}><Amount>1,270.00</Amount></Line>
        <Line name="Transporte" note="Entregas del día" lead={<Dot color="bg-sky-300" />}><Amount>1,250.00</Amount></Line>
      </>
    ),
  },
  {
    id: "turno",
    label: "Turno activo",
    icon: Wallet,
    panel: (
      <>
        <p className="font-semibold text-slate-600">Turno #14, Caja Principal</p>
        <p className={TITLE}>RD$ 48,500.00</p>
        <p className="mt-2 mb-5 text-slate-600">Abierto por Carla a las 8:02 a. m.</p>
        <Line name="Efectivo" lead={<Lead icon={Banknote} />}><Amount>18,200.00</Amount></Line>
        <Line name="Transferencias" lead={<Lead icon={ArrowLeftRight} />}><Amount>30,300.00</Amount></Line>
        <Line name="Tarjetas" lead={<Lead icon={CreditCard} />}><Amount>0.00</Amount></Line>
        <p className="mt-3 rounded-[0.75rem] bg-sky-100 px-4 py-3 font-semibold text-sky-700">42 ventas cobradas en este turno</p>
      </>
    ),
  },
  {
    id: "reportes",
    label: "Reportes",
    icon: ChartColumn,
    panel: (
      <>
        <p className="font-semibold text-slate-600">ITBIS por pagar, diciembre</p>
        <p className={TITLE}>RD$ 52,920.00</p>
        <p className="mt-2 mb-5 text-slate-600">
          Cobrado <span className={NUM}>74,160.00</span> menos adelantado <span className={NUM}>21,240.00</span>
        </p>
        {[["606", "Compras y gastos"], ["607", "Ventas"], ["608", "Comprobantes anulados"]].map(([code, note]) => (
          <Line key={code} name={code} note={note}>
            <span className="flex items-center gap-2 font-semibold text-emerald-700">
              <CircleCheck aria-hidden className="size-4" />
              Listo en .txt
            </span>
          </Line>
        ))}
      </>
    ),
  },
];

/** Panel de ejemplo de la portada, con sus cuatro vistas, y el celular al lado. */
export function HeroDemo() {
  const [view, setView] = useState("ventas");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <>
      <div className={cx("overflow-hidden rounded-3xl border border-slate-200 bg-white lg:mr-28", FLOAT)}>
        <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-[13rem_minmax(0,1fr)]">
          <div className="border-b border-slate-200 bg-slate-50 p-3 md:border-r md:border-b-0 md:p-4">
            <div aria-hidden className="mx-2 mt-1 mb-5 hidden md:block">
              <OrdinaLogo className="h-7 w-auto" />
            </div>
            <div role="tablist" aria-label="Vistas del panel de Ordina" className="grid grid-cols-4 gap-1 md:grid-cols-1">
              {VIEWS.map(({ id, label, icon: Icon }, i) => (
                <button
                  key={id}
                  ref={(el) => {
                    tabs.current[i] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`vista-${id}`}
                  aria-controls={`panel-${id}`}
                  aria-selected={view === id}
                  tabIndex={view === id ? 0 : -1}
                  onClick={() => setView(id)}
                  onKeyDown={(e) => {
                    const move = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
                    if (!move) return;
                    e.preventDefault();
                    const next = (i + move + VIEWS.length) % VIEWS.length;
                    setView(VIEWS[next].id);
                    tabs.current[next]?.focus();
                  }}
                  className={cx(
                    "flex min-h-11 items-center justify-center gap-2.5 rounded-[0.75rem] px-1 text-[0.8125rem] leading-tight font-semibold transition-colors md:justify-start md:px-3 md:text-[0.9375rem]",
                    view === id ? "bg-sky-100 text-pos-brand-hover" : "text-slate-600 hover:bg-slate-100",
                  )}
                >
                  <Icon aria-hidden className="hidden size-5 shrink-0 md:block" />
                  {label}
                </button>
              ))}
            </div>
          </div>
          {/* Las cuatro vistas ocupan el mismo lugar, así la tarjeta no cambia de alto. */}
          <div className="grid grid-cols-[minmax(0,1fr)] p-5 text-left *:col-start-1 *:row-start-1 sm:p-7 lg:pr-40">
            {VIEWS.map(({ id, panel }) => (
              <div key={id} role="tabpanel" id={`panel-${id}`} aria-labelledby={`vista-${id}`} tabIndex={0} className={cx(view !== id && "invisible")}>
                {panel}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div
        role="img"
        aria-label="Ordina en el celular: cobro de una venta de RD$ 1,475.00 en efectivo"
        className={cx("mx-auto mt-8 w-[16.5rem] rounded-[2.5rem] bg-slate-900 p-2 lg:absolute lg:right-8 lg:-bottom-10 lg:mt-0 lg:w-[15.5rem]", FLOAT)}
      >
        <div aria-hidden className="rounded-[2rem] bg-white px-4 pt-3 pb-4 text-left">
          <div className="mx-auto mb-4 h-1.5 w-16 rounded-full bg-slate-200" />
          <p className="mb-2 text-[1.125rem] leading-7 font-bold">Nueva venta</p>
          {[["Café 1 lb", "2 unidades", "700.00"], ["Arroz 10 lb", "1 unidad", "425.00"], ["Aceite 32 oz", "1 unidad", "350.00"]].map(([name, qty, total]) => (
            <div key={name} className="flex items-center justify-between border-t border-slate-200 py-2.5 text-[0.875rem] leading-5">
              <span>
                {name}
                <span className="block text-[0.8125rem] text-slate-600">{qty}</span>
              </span>
              <span className={NUM}>{total}</span>
            </div>
          ))}
          <div className="mt-2 grid grid-cols-2 gap-1 rounded-[0.75rem] bg-slate-100 p-1 text-center text-[0.8125rem] leading-5 font-semibold">
            <span className="rounded-[0.5rem] bg-white py-2 shadow-sm">Efectivo</span>
            <span className="py-2 text-slate-600">Transferencia</span>
          </div>
          <div className="mt-4 flex items-baseline justify-between">
            <span className="text-[0.875rem] text-slate-600">Total</span>
            <span className={cx(NUM, "text-[1.25rem] font-bold")}>RD$ 1,475.00</span>
          </div>
          <div className="mt-3 rounded-[0.75rem] bg-pos-brand py-3 text-center font-bold text-white">Cobrar</div>
        </div>
      </div>
    </>
  );
}
