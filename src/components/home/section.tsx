import type { ReactNode } from "react";

/** Título de cada bloque de Inicio, en letra normal (sin mayúsculas separadas). Con `live`, un punto cian de "en vivo". */
export function SectionTitle({ children, live }: { children: ReactNode; live?: boolean }) {
  return (
    <h2 className="flex items-center gap-2 text-body font-semibold text-pos-ink">
      {live && <span aria-hidden className="h-2 w-2 rounded-full bg-pos-cyan shadow-[0_0_0_4px_rgb(22_188_235/0.2)]" />}
      {children}
    </h2>
  );
}
