"use client";

import { useEffect, useState } from "react";
import { cx } from "../base";

const ANCHORS = [
  { id: "funciones", label: "Funciones" },
  { id: "planes", label: "Planes" },
  { id: "preguntas", label: "Preguntas" },
];

/** Enlaces de la barra de arriba. Marca la sección que se está viendo. */
export function SectionNav() {
  const [here, setHere] = useState<string | null>(null);
  useEffect(() => {
    // Cuenta la sección que cruza el centro de la pantalla.
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => setHere((h) => (e.isIntersecting ? e.target.id : h === e.target.id ? null : h))),
      { rootMargin: "-50% 0px -50% 0px" },
    );
    ANCHORS.forEach((a) => {
      const el = document.getElementById(a.id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);
  return (
    <nav aria-label="Secciones de la página" className="ml-auto flex items-center md:mr-auto md:ml-4">
      {ANCHORS.map((a) => (
        <a
          key={a.id}
          href={`#${a.id}`}
          aria-current={here === a.id ? "true" : undefined}
          className={cx(
            "h-11 items-center rounded-lg px-2 text-[0.9375rem] font-semibold transition-colors hover:text-pos-brand-ink sm:px-3",
            here === a.id ? "text-pos-brand-ink" : "text-pos-slate",
            a.id === "planes" ? "flex" : "hidden md:flex",
          )}
        >
          {a.label}
        </a>
      ))}
    </nav>
  );
}
