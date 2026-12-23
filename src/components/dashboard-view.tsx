"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatRD } from "@/lib/money";
import type { CatalogItem, Shift } from "@/lib/types";
import { useBusiness } from "./business-context";
import { useShift } from "./shift-context";
import { Card, CardTitle, cx, EmptyState, Kpi } from "./ui";

type Step = { done: boolean; title: string; text: string; href: string; cta: string };

/** INICIO: resumen del turno y, para un negocio nuevo, los primeros pasos con estados vacíos accionables. */
export function DashboardView() {
  const { business, canManage } = useBusiness();
  const { shift, totals, loading: shiftLoading } = useShift();
  const [products, setProducts] = useState<number | null>(null);
  const [shiftsEver, setShiftsEver] = useState<number | null>(null);

  useEffect(() => {
    api<{ items: CatalogItem[] }>("/api/catalog?active=1")
      .then((d) => setProducts(d.items.length))
      .catch(() => setProducts(0));
    api<{ shifts: Shift[] }>("/api/shifts")
      .then((d) => setShiftsEver(d.shifts.length))
      .catch(() => setShiftsEver(0));
  }, [shift?.id]);

  const loading = products === null || shiftsEver === null || shiftLoading;
  const hasProducts = (products ?? 0) > 0;
  const hasShift = !!shift;
  const hasSales = (totals?.sales_count ?? 0) > 0;

  const steps: Step[] = [
    {
      done: hasProducts,
      title: "Aún no tienes productos en tu catálogo",
      text: "Crea tu primer producto para empezar a vender.",
      href: "/catalogo",
      cta: canManage ? "Crear mi primer producto" : "Ver catálogo",
    },
    {
      done: hasShift || (shiftsEver ?? 0) > 0,
      title: "No hay un turno abierto",
      text: "Abre tu primer turno para registrar ventas.",
      href: "/ajustes",
      cta: "Abrir mi primer turno",
    },
    {
      done: hasSales || (shiftsEver ?? 0) > 1,
      title: "Todavía no registras ventas",
      text: "Elige los productos en VENTA y cobra: aquí verás el cuadre del turno.",
      href: "/venta",
      cta: "Ir a VENTA",
    },
  ];
  const pending = steps.find((s) => !s.done);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Card>
        <CardTitle>Hola, {business.name}</CardTitle>
        <div className="p-5">
          {loading ? (
            <p className="py-8 text-center text-sm text-pos-slate">Cargando…</p>
          ) : pending && !hasShift ? (
            <EmptyState
              title={pending.title}
              text={pending.text}
              action={
                <Link
                  href={pending.href}
                  className="inline-flex h-10 items-center justify-center rounded-xl bg-linear-to-r from-[#0A78D1] to-pos-blue px-4 text-sm font-semibold text-white shadow-sm shadow-pos-blue/30 hover:brightness-110"
                >
                  {pending.cta}
                </Link>
              }
            />
          ) : totals && shift ? (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Kpi label="Ventas del turno" value={formatRD(totals.sales_total_cents)} sub={`${totals.sales_count} ${totals.sales_count === 1 ? "venta" : "ventas"}`} tone="blue" />
              <Kpi label="Gastos" value={formatRD(totals.expenses_total_cents)} tone="rose" />
              <Kpi label="Efectivo esperado" value={formatRD(totals.expected_cash_cents)} tone="green" />
              <Kpi label="Balance neto" value={formatRD(totals.net_balance_cents)} tone="cyan" />
            </div>
          ) : (
            <EmptyState title="Abre tu primer turno para registrar ventas" text="Sin turno abierto no se pueden cobrar ventas ni anotar gastos." />
          )}
        </div>
      </Card>

      {!loading && steps.some((s) => !s.done) && (
        <Card>
          <CardTitle>Primeros pasos</CardTitle>
          <ol className="divide-y divide-pos-line">
            {steps.map((s, i) => (
              <li key={s.href} className="flex items-center gap-3 px-5 py-3.5">
                <span
                  aria-hidden
                  className={cx(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                    s.done ? "bg-pos-green-soft text-pos-green-ink" : "bg-pos-blue-soft text-pos-blue-ink",
                  )}
                >
                  {s.done ? "✓" : i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cx("text-sm font-semibold", s.done && "text-pos-slate line-through decoration-pos-slate/50")}>
                    {["Crear tu primer producto", "Abrir tu primer turno", "Registrar tu primera venta"][i]}
                  </p>
                  {!s.done && <p className="text-xs text-pos-slate">{s.text}</p>}
                </div>
                {!s.done && (
                  <Link href={s.href} className="text-xs font-semibold text-pos-blue-ink underline underline-offset-2">
                    {s.cta}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </Card>
      )}
    </div>
  );
}
