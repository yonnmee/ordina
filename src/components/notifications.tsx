"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isLow, isOverdue } from "@/lib/business";
import type { InventoryItem, Order } from "@/lib/types";
import { Popover } from "./popover";
import { useShift } from "./shift-context";
import { useApi } from "./use-api";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Avisos con datos reales: turno sin abrir, pedidos vencidos sin cobrar e insumos con stock bajo. */
export function Notifications() {
  const { shift, loading, error } = useShift();
  const pathname = usePathname();
  // Se actualiza al cambiar de sección, si lo que se sabe tiene más de medio minuto. Si falla, se queda con lo último.
  const { data: orders } = useApi<{ orders: Order[] }>("/api/orders", { maxAge: 30_000, reloadKey: pathname });
  const { data: inventory } = useApi<{ items: InventoryItem[] }>("/api/inventory", { maxAge: 30_000, reloadKey: pathname });
  const overdue = orders?.orders.filter((o) => isOverdue(o, Date.now())).length ?? 0;
  const low = inventory?.items.filter(isLow).length ?? 0;

  const items = [
    ...(!loading && !error && !shift ? [{ href: "/flujo-de-caja", title: "No hay turno abierto", detail: "Ábrelo para registrar ventas y gastos." }] : []),
    ...(overdue > 0 ? [{ href: "/pedidos", title: plural(overdue, "pedido vencido", "pedidos vencidos"), detail: "Pasó su entrega y falta cobrar." }] : []),
    ...(low > 0 ? [{ href: "/inventario", title: plural(low, "insumo con stock bajo", "insumos con stock bajo"), detail: "Conviene reponer." }] : []),
  ];

  const count = overdue + low + (!loading && !error && !shift ? 1 : 0);

  return (
    <Popover
      label={count ? `Notificaciones: ${count}` : "Notificaciones"}
      buttonClassName="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-pos-ink transition-colors hover:bg-pos-fill hover:text-pos-link"
      button={
        <>
          <Bell aria-hidden className="h-[22px] w-[22px]" strokeWidth={1.8} />
          {items.length > 0 && (
            // Cuántas cosas hay que atender, sumando pedidos e insumos (no cuántas líneas).
            <span aria-hidden className="absolute top-0.5 right-0 flex h-4.5 min-w-4.5 items-center justify-center rounded-full border-2 border-pos-card bg-pos-rose px-1 text-[10px] leading-none font-bold text-white tabular-nums">
              {count > 99 ? "99+" : count}
            </span>
          )}
        </>
      }
      panelClassName="top-full right-0 mt-1 w-72"
    >
      <p className="border-b border-pos-line px-4 py-3 text-sm font-semibold">Notificaciones</p>
      {items.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-pos-slate">Todo en orden.</p>
      ) : (
        <ul className="divide-y divide-pos-line">
          {items.map((i) => (
            <li key={i.title}>
              <Link href={i.href} className="block px-4 py-3 hover:bg-pos-hover">
                <span className="block text-sm font-semibold">{i.title}</span>
                <span className="block text-xs text-pos-slate">{i.detail}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Popover>
  );
}
