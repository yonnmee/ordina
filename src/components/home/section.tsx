import type { ReactNode } from "react";

/** Título pequeño de cada bloque de Inicio. Con `live`, un punto verde de "en vivo". */
export function SectionTitle({ children, live }: { children: ReactNode; live?: boolean }) {
  return (
    <h2 className="flex items-center gap-2 text-[0.8125rem] font-semibold tracking-wider text-pos-slate uppercase">
      {live && <span aria-hidden className="h-2 w-2 rounded-full bg-pos-ok" />}
      {children}
    </h2>
  );
}
