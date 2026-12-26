"use client";

import { TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import type { FiscalMode } from "@/lib/fiscal/types";
import { useBusiness } from "../business-context";
import { Alert, Badge, Card, cx, Empty, Select, useToast } from "../ui";
import { CierreZ } from "./cierre-z";
import { Compras } from "./compras";
import { Comprobantes } from "./comprobantes";
import { Configuracion } from "./configuracion";
import { Declaraciones } from "./declaraciones";
import { Envios } from "./envios";
import { Recibidos } from "./recibidos";
import { type FiscalSetup, monthOptions, type TabProps, useLoad } from "./shared";

const TABS = [
  { id: "comprobantes", label: "Comprobantes", view: Comprobantes, monthly: true },
  { id: "compras", label: "Compras", view: Compras, monthly: true },
  { id: "recibidos", label: "Recibidos", view: Recibidos, monthly: false },
  { id: "declaraciones", label: "Declaraciones", view: Declaraciones, monthly: true },
  { id: "cierre", label: "Cierre Z", view: CierreZ, monthly: false },
  { id: "envios", label: "Envíos a la DGII", view: Envios, monthly: false },
] as const;
type TabId = (typeof TABS)[number]["id"] | "configuracion";

const MODE_LABEL: Record<FiscalMode, string> = { TRADITIONAL: "Comprobantes tradicionales (serie B)", ELECTRONIC: "Factura electrónica (e-CF)" };

/** IMPUESTOS: comprobantes fiscales, compras, declaraciones y configuración con la DGII. */
export function ImpuestosView() {
  const { canManage } = useBusiness();
  if (!canManage) return <Alert>Solo el dueño o un administrador puede ver los impuestos del negocio.</Alert>;
  return <Manager />;
}

function Manager() {
  const toast = useToast();
  const { data: setup, error, reload } = useLoad<FiscalSetup>("/api/fiscal/profile");
  const [tab, setTab] = useState<TabId>("comprobantes");
  const [months] = useState(() => monthOptions());
  const [period, setPeriod] = useState(months[0].value);

  // La pestaña queda en la dirección (#compras): se puede volver a ella o compartirla.
  useEffect(() => {
    const read = () => {
      const id = window.location.hash.slice(1);
      if (id === "configuracion" || TABS.some((t) => t.id === id)) setTab(id as TabId);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  // Al entrar, aprovecha para enviar lo que haya quedado pendiente con la DGII.
  const electronic = setup?.profile?.fiscal_mode === "ELECTRONIC";
  const synced = useRef(false);
  useEffect(() => {
    if (!electronic || synced.current) return;
    synced.current = true;
    api("/api/fiscal/sync?auto=1", { method: "POST" })
      .then(reload)
      .catch(() => {});
  }, [electronic, reload]);

  // En el celular no caben todas las pestañas: se desliza hasta la activa.
  const tabs = useRef<HTMLElement>(null);
  const ready = !!setup?.profile;
  useEffect(() => {
    const nav = tabs.current;
    const active = nav?.querySelector<HTMLElement>(`a[href="#${tab}"]`);
    if (nav && active) nav.scrollLeft += active.getBoundingClientRect().left - nav.getBoundingClientRect().left - (nav.clientWidth - active.clientWidth) / 2;
  }, [tab, ready]);

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!setup) {
    return (
      <Card>
        <Empty>Cargando…</Empty>
      </Card>
    );
  }
  if (!setup.available) return <Alert tone="error">La facturación fiscal todavía no está activa en la base de datos (falta la migración 012).</Alert>;

  const { profile } = setup;
  if (!profile) {
    return (
      <div className="flex flex-col gap-4">
        <Alert>Completa los datos fiscales del negocio para empezar a emitir comprobantes. Mientras tanto, Venta sigue funcionando igual que siempre.</Alert>
        <Configuracion setup={setup} notify={toast.show} refreshSetup={reload} />
        {toast.node}
      </div>
    );
  }

  const current = TABS.find((t) => t.id === tab);
  const props: TabProps = { profile, period, notify: toast.show, refreshSetup: reload };
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="brand">{MODE_LABEL[profile.fiscal_mode]}</Badge>
        {electronic && profile.dgii_environment !== "Prod" && <Badge tone="warn">Ambiente de prueba ({profile.dgii_environment}): sin validez fiscal</Badge>}
        {profile.contingency_source && <Badge tone="danger">En contingencia</Badge>}
      </div>

      {(setup.alerts ?? []).length > 0 && (
        <ul className="flex flex-col gap-1.5 rounded-2xl bg-pos-amber-soft px-4 py-3 text-sm text-pos-amber-ink">
          {setup.alerts!.map((a) => (
            <li key={a} className="flex items-start gap-2">
              <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0">{a}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <nav ref={tabs} aria-label="Secciones de impuestos" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
          <ul className="flex w-max gap-1 rounded-full border border-pos-edge bg-pos-soft p-0.5">
            {[...TABS, { id: "configuracion" as const, label: "Configuración" }].map((t) => (
              <li key={t.id}>
                <a
                  href={`#${t.id}`}
                  aria-current={tab === t.id ? "page" : undefined}
                  className={cx(
                    "flex h-10 items-center rounded-full px-3.5 text-sm whitespace-nowrap transition-colors sm:h-9",
                    tab === t.id ? "bg-pos-brand font-semibold text-white shadow-[0_1px_4px_rgb(8_102_232/0.3)]" : "font-medium text-pos-slate hover:text-pos-brand-ink",
                  )}
                >
                  {t.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        {current?.monthly && (
          <Select aria-label="Mes" value={period} onChange={(e) => setPeriod(e.target.value)} className="sm:w-52">
            {months.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        )}
      </div>

      {current ? <current.view {...props} /> : <Configuracion setup={setup} notify={toast.show} refreshSetup={reload} />}
      {toast.node}
    </div>
  );
}
