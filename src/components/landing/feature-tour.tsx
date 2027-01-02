"use client";

import { Check, ChartColumn, ClipboardList, FileText, Package, Receipt, type LucideIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { cx } from "../base";
import { Badge, Button } from "../ui";
import { useRollingNumber, useSeen } from "../motion";
import { rd } from "./demo-sales";

const TABS: { id: string; icon: LucideIcon; title: string; text: string; scene: () => ReactNode }[] = [
  { id: "pedidos", icon: ClipboardList, title: "Pedidos", text: "De pendiente a entregado, con abono y cobro al entregar.", scene: Orders },
  { id: "inventario", icon: Package, title: "Inventario", text: "Entradas, salidas y conteo, con aviso cuando algo se está acabando.", scene: Stock },
  { id: "gastos", icon: Receipt, title: "Gastos", text: "Anota lo que sale de la caja o del banco, con su categoría.", scene: Expenses },
  { id: "reportes", icon: ChartColumn, title: "Reportes", text: "Por turno o por fechas, con gráficas. Se imprimen o se bajan en CSV.", scene: Week },
  { id: "comprobantes", icon: FileText, title: "Comprobantes fiscales", text: "NCF, compras con comprobante y los reportes 606, 607 y 608 de apoyo para tu contador.", scene: Fiscal },
];

/** Funciones en pestañas: cada una trae un ejemplo que responde al tocarlo. */
export function FeatureTour() {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  function move(e: React.KeyboardEvent) {
    const last = TABS.length - 1;
    const next = { ArrowRight: active === last ? 0 : active + 1, ArrowDown: active === last ? 0 : active + 1, ArrowLeft: active === 0 ? last : active - 1, ArrowUp: active === 0 ? last : active - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  }

  return (
    <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-10">
      <div role="tablist" aria-label="Funciones de Ordina" onKeyDown={move} className="flex flex-wrap gap-2 lg:flex-col lg:flex-nowrap lg:gap-1">
        {TABS.map((t, i) => {
          const on = i === active;
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={on}
              aria-controls="panel-funciones"
              tabIndex={on ? 0 : -1}
              onClick={() => setActive(i)}
              className={cx(
                "group flex min-h-11 items-center gap-2 rounded-full px-4 text-left text-sm font-semibold transition-colors lg:items-start lg:gap-4 lg:rounded-card lg:p-4",
                on ? "bg-pos-brand text-white lg:bg-pos-brand-soft lg:text-pos-ink" : "bg-pos-fill text-pos-brand-ink hover:bg-pos-brand-soft-hover lg:bg-transparent lg:text-pos-ink lg:hover:bg-pos-hover",
              )}
            >
              <span aria-hidden className={cx("flex shrink-0 items-center justify-center transition-colors lg:h-11 lg:w-11 lg:rounded-xl", on ? "lg:bg-pos-brand lg:text-white" : "lg:bg-pos-fill lg:text-pos-brand-ink")}>
                <t.icon className="h-[18px] w-[18px] lg:h-[22px] lg:w-[22px]" />
              </span>
              <span className="min-w-0">
                <span className="block lg:text-lg lg:leading-snug lg:font-bold">{t.title}</span>
                <span className="mt-1 hidden text-[0.9375rem] leading-relaxed font-normal text-pos-slate lg:block">{t.text}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id="panel-funciones" aria-labelledby={`tab-${TABS[active].id}`} className="flex min-h-[25rem] flex-col rounded-panel bg-pos-fill p-4 sm:p-7 lg:sticky lg:top-24 lg:self-start">
        <p className="mb-4 text-[0.9375rem] leading-relaxed text-pos-slate lg:hidden">{TABS[active].text}</p>
        {/* Todas quedan montadas: al volver a una pestaña, el ejemplo sigue como se dejó. */}
        {TABS.map((t, i) => (
          <div key={t.id} hidden={i !== active} className={cx("flex-1 flex-col justify-center", i === active && "flex")}>
            <t.scene />
          </div>
        ))}
      </div>
    </div>
  );
}

function Scene({ title, children, hint }: { title: string; children: ReactNode; hint: string }) {
  return (
    <>
      <div className="rounded-card border border-pos-edge bg-pos-card p-4 text-sm sm:p-5">
        <p className="mb-3 text-base font-bold text-pos-ink">{title}</p>
        {children}
      </div>
      <p className="mt-3 text-center text-[0.8125rem] text-pos-slate">{hint}</p>
    </>
  );
}

const ORDERS = [
  { who: "Ana", what: "20 empanadas, 4:00 p. m.", total: 1_500_00, deposit: 500_00 },
  { who: "Luis", what: "12 quipes, 5:30 p. m.", total: 960_00, deposit: 0 },
];

function Orders() {
  const [done, setDone] = useState<string[]>([]);
  return (
    <Scene title="Pedidos de hoy" hint="Entrega un pedido y mira cómo cambia">
      <ul className="flex flex-col divide-y divide-pos-line">
        {ORDERS.map((o) => {
          const delivered = done.includes(o.who);
          return (
            <li key={o.who} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3.5">
              <div className="min-w-0 flex-1 basis-40">
                <p className="flex items-center gap-2 font-semibold text-pos-ink">
                  {o.who}
                  <span key={String(delivered)} className={cx(delivered && "anim-pop")}>
                    <Badge tone={delivered ? "ok" : "warn"}>{delivered ? "Entregado" : "Pendiente"}</Badge>
                  </span>
                </p>
                <p className="text-pos-slate">{o.what}</p>
                <p className="text-pos-slate tabular-nums">
                  {!delivered && o.deposit > 0 && <span className="whitespace-nowrap">Abono {rd(o.deposit)}, </span>}
                  <span className="whitespace-nowrap">{delivered ? `Cobrado ${rd(o.total)}` : `Falta ${rd(o.total - o.deposit)}`}</span>
                </p>
              </div>
              <Button variant={delivered ? "ghost" : "primary"} aria-label={delivered ? `Deshacer la entrega de ${o.who}` : `Entregar y cobrar el pedido de ${o.who}`} onClick={() => setDone((d) => (delivered ? d.filter((w) => w !== o.who) : [...d, o.who]))}>
                {delivered ? "Deshacer" : "Entregar y cobrar"}
              </Button>
            </li>
          );
        })}
      </ul>
    </Scene>
  );
}

const FULL = 40;
const LOW = 12;

function Stock() {
  const [left, setLeft] = useState(20);
  const low = left <= LOW;
  return (
    <Scene title="Harina" hint="Cada venta descuenta los insumos de su receta">
      <p className="flex items-center justify-between gap-3">
        <span className="text-2xl font-bold text-pos-ink tabular-nums">{left} lb</span>
        <span key={String(low)} className="anim-pop">
          <Badge tone={low ? "warn" : "ok"}>{low ? "Stock bajo" : "Suficiente"}</Badge>
        </span>
      </p>
      <div aria-hidden className="relative mt-3 h-4 rounded-full bg-pos-fill">
        <span className={cx("absolute inset-y-0 left-0 rounded-full transition-[width,background-color] duration-300", low ? "bg-pos-warn" : "bg-pos-brand")} style={{ width: `${(left / FULL) * 100}%` }} />
        <span className="absolute -inset-y-1 w-0.5 bg-pos-ink" style={{ left: `${(LOW / FULL) * 100}%` }} />
      </div>
      <p className="mt-2 text-pos-slate" style={{ paddingLeft: `calc(${(LOW / FULL) * 100}% - 1.5rem)` }}>
        Mínimo {LOW} lb
      </p>
      <div className="mt-4 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
        <Button variant="primary" disabled={left < 2} onClick={() => setLeft((n) => n - 2)}>
          Vender 20 empanadas
        </Button>
        <Button disabled={left >= FULL} onClick={() => setLeft((n) => Math.min(FULL, n + 25))}>
          Entrada de 25 lb
        </Button>
      </div>
    </Scene>
  );
}

const EXPENSES = [
  { name: "Gas", category: "Servicios", cents: 850_00, color: "bg-pos-brand" },
  { name: "Harina y queso", category: "Insumos", cents: 2_050_00, color: "bg-pos-cyan" },
  { name: "Envío", category: "Transporte", cents: 300_00, color: "bg-pos-navy-2" },
];

function Expenses() {
  const [on, setOn] = useState([true, false, false]);
  const total = EXPENSES.reduce((sum, e, i) => sum + (on[i] ? e.cents : 0), 0);
  const shown = useRollingNumber(total) ?? 0;
  return (
    <Scene title="Gastos del turno" hint="Toca un gasto para anotarlo o quitarlo">
      <p className="text-2xl font-bold text-pos-ink tabular-nums">{rd(shown)}</p>
      <div aria-hidden className="mt-3 flex h-4 overflow-hidden rounded-full bg-pos-fill">
        {EXPENSES.map((e, i) => (
          <span key={e.name} className={cx("transition-[width] duration-300", e.color)} style={{ width: `${on[i] ? (e.cents / total) * 100 : 0}%` }} />
        ))}
      </div>
      <div className="mt-4 flex flex-col gap-2">
        {EXPENSES.map((e, i) => (
          <button
            key={e.name}
            type="button"
            aria-pressed={on[i]}
            onClick={() => setOn((v) => v.map((x, k) => (k === i ? !x : x)))}
            className={cx("flex min-h-13 items-center gap-3 rounded-xl border px-3.5 py-2 text-left transition-[border-color,background-color,scale] active:scale-[0.98]", on[i] ? "border-pos-brand bg-pos-brand-soft" : "border-pos-edge hover:border-pos-field")}
          >
            <span aria-hidden className={cx("flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white", on[i] ? e.color : "border border-pos-field")}>
              {on[i] && <Check className="h-3 w-3" strokeWidth={3.2} />}
            </span>
            <span className="min-w-0 flex-1 leading-tight font-semibold text-pos-ink">
              {e.name}
              <span className="block font-normal text-pos-slate">{e.category}</span>
            </span>
            <span className="font-semibold whitespace-nowrap tabular-nums">{rd(e.cents)}</span>
          </button>
        ))}
      </div>
    </Scene>
  );
}

const DAYS = [
  { day: "Lunes", cents: 6_450_00 },
  { day: "Martes", cents: 5_900_00 },
  { day: "Miércoles", cents: 7_200_00 },
  { day: "Jueves", cents: 8_150_00 },
  { day: "Viernes", cents: 11_300_00 },
  { day: "Sábado", cents: 13_600_00 },
  { day: "Domingo", cents: 9_250_00 },
];
const TOP = Math.max(...DAYS.map((d) => d.cents));

function Week() {
  const [day, setDay] = useState(5);
  const [box, seen] = useSeen<HTMLDivElement>();
  const shown = useRollingNumber(DAYS[day].cents) ?? 0;
  return (
    <Scene title="Ventas de la semana" hint="Toca un día para ver lo vendido">
      <p className="text-pos-slate">{DAYS[day].day}</p>
      <p className="text-2xl font-bold text-pos-ink tabular-nums">{rd(shown)}</p>
      <div ref={box} role="radiogroup" aria-label="Día de la semana" className="mt-3 flex h-44 gap-1.5 sm:gap-2.5">
        {DAYS.map((d, i) => (
          <button key={d.day} type="button" role="radio" aria-checked={i === day} aria-label={`${d.day}: ${rd(d.cents)}`} onClick={() => setDay(i)} onPointerEnter={(e) => e.pointerType === "mouse" && setDay(i)} className="flex min-w-0 flex-1 flex-col justify-end gap-1.5 rounded-lg">
            <span
              className={cx("w-full rounded-t-lg transition-[height,background-color] duration-500 ease-out", i === day ? "bg-pos-brand" : "bg-[var(--pos-chart-4)]")}
              style={{ height: seen ? `${(d.cents / TOP) * 82}%` : "4%", transitionDelay: `${seen ? 0 : i * 40}ms` }}
            />
            <span aria-hidden className={cx("text-center text-xs", i === day ? "font-bold text-pos-ink" : "text-pos-slate")}>
              {d.day.slice(0, 2)}
            </span>
          </button>
        ))}
      </div>
    </Scene>
  );
}

const REPORTS = [
  { code: "606", name: "Compras y gastos", text: "Lo que compraste con comprobante, con el RNC del suplidor, el NCF y el ITBIS.", row: ["Suplidor de harina", "ITBIS incluido"] },
  { code: "607", name: "Ventas", text: "Las ventas en las que diste comprobante, con su NCF y el ITBIS cobrado.", row: ["Cliente con RNC", "Crédito fiscal"] },
  { code: "608", name: "Anulados", text: "Los comprobantes que anulaste en el mes y el motivo de cada uno.", row: ["Comprobante anulado", "Error en los datos"] },
];

function Fiscal() {
  const [open, setOpen] = useState(0);
  const r = REPORTS[open];
  return (
    <Scene title="Reportes de apoyo" hint="Toca un reporte para ver qué lleva">
      <div role="radiogroup" aria-label="Reporte" className="grid grid-cols-3 gap-2">
        {REPORTS.map((x, i) => (
          <button
            key={x.code}
            type="button"
            role="radio"
            aria-checked={i === open}
            onClick={() => setOpen(i)}
            className={cx("h-14 rounded-xl text-xl font-bold tabular-nums transition-[color,background-color,scale] active:scale-95", i === open ? "bg-pos-brand text-white" : "bg-pos-fill text-pos-brand-ink hover:bg-pos-brand-soft-hover")}
          >
            {x.code}
          </button>
        ))}
      </div>
      <div key={r.code} className="anim-line mt-4 min-h-32">
        <p className="text-base font-bold text-pos-ink">{r.name}</p>
        <p className="mt-1 text-[0.9375rem] leading-relaxed text-pos-slate">{r.text}</p>
        <p className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-pos-soft px-3.5 py-3">
          <span className="font-semibold text-pos-ink">{r.row[0]}</span>
          <span className="text-pos-slate">{r.row[1]}</span>
        </p>
      </div>
    </Scene>
  );
}
