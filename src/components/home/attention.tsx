"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { isLow, isOverdue } from "@/lib/business";
import type { InventoryItem, Order } from "@/lib/types";
import { useShift } from "../shift-context";
import { Card, CardTitle, cx, Empty } from "../ui";
import { useApi } from "../use-api";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Lo mismo que avisa la campana (notifications.tsx), a la vista en Inicio. */
export function Attention({ className }: { className?: string }) {
  const { shift, loading, error } = useShift();
  const orders = useApi<{ orders: Order[] }>("/api/orders", { maxAge: 30_000 });
  const inventory = useApi<{ items: InventoryItem[] }>("/api/inventory", { maxAge: 30_000 });
  const overdue = orders.data?.orders.filter((o) => isOverdue(o, Date.now())).length ?? 0;
  const low = inventory.data?.items.filter(isLow).length ?? 0;
  const items = [
    ...(!loading && !error && !shift ? [{ href: "/flujo-de-caja", title: "No hay turno abierto", detail: "Ábrelo para registrar ventas y gastos.", cta: "Abrir turno" }] : []),
    ...(overdue > 0 ? [{ href: "/pedidos", title: plural(overdue, "pedido vencido", "pedidos vencidos"), detail: "Pasó su entrega y falta cobrar.", cta: "Ver pedidos" }] : []),
    ...(low > 0 ? [{ href: "/inventario", title: plural(low, "insumo con stock bajo", "insumos con stock bajo"), detail: "Conviene reponer.", cta: "Ver insumos" }] : []),
  ];
  const pending = loading || orders.loading || inventory.loading;
  const failed = error || orders.error || inventory.error;

  return (
    <Card className={cx("min-w-0", className)}>
      <CardTitle>Para atender</CardTitle>
      {items.length === 0 ? (
        <Empty>{pending ? "Cargando…" : failed ? "No se pudo revisar todo." : "Todo en orden."}</Empty>
      ) : (
        <ul className="flex flex-col gap-2 p-4">
          {items.map((i) => (
            <li key={i.href}>
              <Link href={i.href} className="block rounded-xl bg-pos-amber-soft px-4 py-3 text-pos-amber-ink">
                <span className="block text-sm font-bold">{i.title}</span>
                <span className="block text-[0.8125rem]">{i.detail}</span>
                <span className="mt-1 flex items-center gap-1 text-sm font-semibold underline underline-offset-2">
                  {i.cta}
                  <ChevronRight aria-hidden className="h-4 w-4" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
