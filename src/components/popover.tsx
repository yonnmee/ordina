"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "./ui";

/** Botón con un panel desplegable: se cierra con Escape, al tocar fuera o al elegir un enlace. */
export function Popover({
  label,
  button,
  buttonClassName,
  panelClassName,
  className,
  children,
}: {
  label: string;
  button: ReactNode;
  buttonClassName?: string;
  panelClassName?: string;
  /** Clases del contenedor (por ejemplo, para que ocupe el ancho que sobra). */
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);
  return (
    <div ref={box} className={cx("relative", className)}>
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen((v) => !v)} className={buttonClassName}>
        {button}
      </button>
      {open && (
        <div
          onClick={(e) => {
            if ((e.target as Element).closest("a")) setOpen(false);
          }}
          className={cx("absolute z-50 overflow-hidden rounded-card border border-pos-edge bg-pos-card text-pos-ink shadow-float", panelClassName)}
        >
          {children}
        </div>
      )}
    </div>
  );
}
