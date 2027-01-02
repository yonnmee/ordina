"use client";

import { ClipboardList, Package, Plus, Receipt, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useBusiness } from "./business-context";
import { Popover } from "./popover";
import { useParamRequest } from "./url-request";

const OPTIONS: { href: string; label: string; icon: typeof Plus; manager?: boolean }[] = [
  { href: "/venta", label: "Venta", icon: ShoppingBag },
  { href: "/pedidos?nuevo=1", label: "Pedido", icon: ClipboardList },
  { href: "/gastos", label: "Gasto", icon: Receipt },
  { href: "/inventario?nuevo=1", label: "Insumo", icon: Package, manager: true },
];

/** Botón "+" de la barra superior: crear venta, pedido, gasto o insumo. */
export function NewMenu() {
  const { canManage } = useBusiness();
  return (
    <Popover
      label="Nuevo"
      buttonClassName="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-pos-brand text-white transition-colors hover:bg-pos-brand-hover"
      button={<Plus aria-hidden className="h-5 w-5" strokeWidth={2.4} />}
      panelClassName="top-full right-0 mt-2 w-48"
    >
      <ul className="py-1.5">
        {OPTIONS.filter((o) => canManage || !o.manager).map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link href={href} className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium hover:bg-pos-hover">
              <Icon aria-hidden className="h-[18px] w-[18px] text-pos-slate" strokeWidth={1.8} />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </Popover>
  );
}

/** Abre el formulario de crear cuando se llega con ?nuevo=1 (desde "+ Nuevo") y limpia la dirección. */
export function useNewParam(open: () => void) {
  useParamRequest("nuevo", "1", open);
}
