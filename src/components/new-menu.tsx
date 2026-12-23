"use client";

import { ClipboardList, Package, Plus, Receipt, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { Popover } from "./popover";

const OPTIONS = [
  { href: "/venta", label: "Venta", icon: ShoppingBag },
  { href: "/pedidos?nuevo=1", label: "Pedido", icon: ClipboardList },
  { href: "/gastos", label: "Gasto", icon: Receipt },
  { href: "/inventario?nuevo=1", label: "Insumo", icon: Package },
];

/** Botón "+ Nuevo" del menú lateral. */
export function NewMenu() {
  return (
    <Popover
      label="Nuevo"
      buttonClassName="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-white text-sm font-semibold text-white transition-colors hover:bg-white/10"
      button={
        <>
          <Plus aria-hidden className="h-4 w-4" strokeWidth={2.4} /> Nuevo
        </>
      }
      panelClassName="top-full left-0 mt-2 w-full"
    >
      <ul className="py-1.5">
        {OPTIONS.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link href={href} className="flex items-center gap-3 px-4 py-2.5 text-sm font-medium hover:bg-pos-soft">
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
  const requested = useSearchParams().get("nuevo") === "1";
  const pathname = usePathname();
  const router = useRouter();
  const callback = useRef(open);
  callback.current = open;
  useEffect(() => {
    if (!requested) return;
    callback.current();
    router.replace(pathname);
  }, [requested, pathname, router]);
}
