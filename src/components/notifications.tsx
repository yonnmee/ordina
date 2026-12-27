"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { isLow, isOverdue } from "@/lib/business";
import { api } from "@/lib/client";
import type { InventoryItem, Order } from "@/lib/types";
import { Popover } from "./popover";
import { useShift } from "./shift-context";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Avisos con datos reales: turno sin abrir, pedidos vencidos sin cobrar e insumos con stock bajo. */
export function Notifications() {
  const { shift, loading, error } = useShift();
  const pathname = usePathname();
  const [overdue, setOverdue] = useState(0);
  const [low, setLow] = useState(0);

  // Se actualiza al cambiar de sección. Si falla, se queda con lo último que se supo.
  useEffect(() => {
    api<{ orders: Order[] }>("/api/orders")
      .then((d) => setOverdue(d.orders.filter((o) => isOverdue(o, Date.now())).length))
      .catch(() => {});
    api<{ items: InventoryItem[] }>("/api/inventory")
      .then((d) => setLow(d.items.filter(isLow).length))
      .catch(() => {});
  }, [pathname]);

  const items = [
    ...(!loading && !error && !shift ? [{ href: "/flujo-de-caja", title: "No hay turno abierto", detail: "Ábrelo para registrar ventas y gastos." }] : []),
    ...(overdue > 0 ? [{ href: "/pedidos", title: plural(overdue, "pedido vencido", "pedidos vencidos"), detail: "Pasó su entrega y falta cobrar." }] : []),
    ...(low > 0 ? [{ href: "/inventario", title: plural(low, "insumo con stock bajo", "insumos con stock bajo"), detail: "Conviene reponer." }] : []),
  ];

  return (
    <Popover
      label={items.length ? `Notificaciones: ${items.length}` : "Notificaciones"}
      buttonClassName="relative flex h-10 w-10 items-center justify-center rounded-full text-pos-ink transition-colors hover:bg-pos-fill hover:text-pos-link md:h-11 md:w-11"
      button={
        <>
          <Bell aria-hidden className="h-[22px] w-[22px]" strokeWidth={1.8} />
          {items.length > 0 && <span aria-hidden className="absolute top-2 right-2 h-2.5 w-2.5 rounded-full border-2 border-pos-card bg-pos-expense" />}
        </>
      }
      // En teléfono la campana no está pegada al borde: el panel se corre a la derecha para no salirse.
      panelClassName="top-full right-0 mt-1 w-72 max-sm:-right-22"
    >
      <p className="border-b border-pos-line px-4 py-3 text-sm font-semibold">Notificaciones</p>
      {items.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-pos-slate">Todo en orden.</p>
      ) : (
        <ul className="divide-y divide-pos-line">
          {items.map((i) => (
            <li key={i.title}>
              <Link href={i.href} className="block px-4 py-3 hover:bg-pos-soft">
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
