import { HandCoins } from "lucide-react";
import Link from "next/link";
import { navIcon } from "../nav-icons";
import { SectionTitle } from "./section";

/** `id` es el de src/lib/navigation.ts, para usar el mismo icono del menú. */
const SHORTCUTS = [
  { id: "transacciones", label: "Transacciones", href: "/transacciones" },
  { id: "pedidos", label: "Pedidos", href: "/pedidos" },
  { id: "catalogo", label: "Productos", href: "/catalogo" },
  { id: "insumos", label: "Insumos", href: "/inventario" },
  { id: "caja", label: "Caja", href: "/flujo-de-caja" },
  { id: "me-deben", label: "Me deben", href: "/pedidos" },
  { id: "gastos", label: "Gastos", href: "/gastos" },
  { id: "reporte", label: "Reportes", href: "/reporte" },
];

export function Shortcuts() {
  return (
    <section aria-label="Lo que más usas" className="no-print flex flex-col gap-3">
      <SectionTitle>Lo que más usas</SectionTitle>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3 xl:grid-cols-8">
        {SHORTCUTS.map((s) => {
          const Icon = s.id === "me-deben" ? HandCoins : navIcon(s.id);
          return (
            <li key={s.id}>
              <Link
                href={s.href}
                prefetch
                className="flex h-full min-h-22 flex-col items-center justify-center gap-2 rounded-card border border-pos-edge bg-pos-card px-1 py-3 text-center text-[0.8125rem] leading-tight font-semibold text-pos-ink shadow-card transition-[border-color,box-shadow] hover:border-pos-field hover:shadow-hover"
              >
                <Icon aria-hidden className="h-6 w-6 text-pos-link" strokeWidth={1.8} />
                {s.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
