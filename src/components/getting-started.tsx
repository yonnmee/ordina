"use client";

import { Check, DoorOpen, Package, ShoppingBag } from "lucide-react";
import Link from "next/link";
import type { CatalogItem, Shift } from "@/lib/types";
import { useBusiness } from "./business-context";
import { useShift } from "./shift-context";
import { Card, CardTitle, cx, EmptyState, linkButtonClass } from "./ui";
import { useApi } from "./use-api";

/** Primeros pasos de un negocio nuevo, con estados vacíos accionables. No se muestra cuando ya está en marcha. */
export function GettingStarted() {
  const { canManage } = useBusiness();
  const { shift, totals, loading: shiftLoading } = useShift();
  const catalog = useApi<{ items: CatalogItem[] }>("/api/catalog?active=1", { reloadKey: shift?.id });
  const history = useApi<{ shifts: Shift[] }>("/api/shifts", { reloadKey: shift?.id });
  // Si no se pudo leer, se supone que el negocio ya está en marcha.
  const products = catalog.data ? catalog.data.items.length : catalog.error ? 1 : null;
  const shiftsEver = history.data ? history.data.shifts.length : history.error ? 1 : null;

  if (products === null || shiftsEver === null || shiftLoading) return null;
  const hasShift = !!shift || shiftsEver > 0;
  const steps = [
    { done: products > 0, name: "Crear tu primer producto", icon: Package, title: "Aún no tienes productos en tu catálogo", text: "Crea tu primer producto para empezar a vender.", href: "/catalogo", cta: canManage ? "Crear mi primer producto" : "Ver catálogo" },
    { done: hasShift, name: "Abrir tu primer turno", icon: DoorOpen, title: "No hay un turno abierto", text: "Abre tu primer turno para registrar ventas.", href: "/flujo-de-caja", cta: "Abrir mi primer turno" },
    { done: (totals?.sales_count ?? 0) > 0 || shiftsEver > 1, name: "Registrar tu primera venta", icon: ShoppingBag, title: "Todavía no registras ventas", text: "Toca Cobrar, elige los productos y confirma el pago.", href: "/venta", cta: "Ir a Ventas" },
  ];
  const pending = steps.find((s) => !s.done);
  if (!pending) return null;

  return (
    <Card>
      <CardTitle>Primeros pasos</CardTitle>
      <div className="p-5">
        <EmptyState icon={pending.icon} title={pending.title} text={pending.text} action={<Link href={pending.href} className={linkButtonClass}>{pending.cta}</Link>} />
      </div>
      <ol className="divide-y divide-pos-line border-t border-pos-line">
        {steps.map((s, i) => (
          <li key={s.href} className="flex items-center gap-3 px-5 py-3">
            <span aria-hidden className={cx("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold", s.done ? "bg-pos-ok-soft text-pos-ok-ink" : "bg-pos-brand-soft text-pos-brand-ink")}>
              {s.done ? <Check className="h-4 w-4" /> : i + 1}
            </span>
            <p className={cx("text-sm font-semibold", s.done && "text-pos-slate line-through")}>{s.name}</p>
          </li>
        ))}
      </ol>
    </Card>
  );
}
