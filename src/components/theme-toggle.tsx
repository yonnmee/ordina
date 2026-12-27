"use client";

import { Moon, Sun } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { restoreAppearance, useAppearance } from "./use-appearance";

/** Interruptor claro/oscuro de la barra superior: sol en claro, luna en oscuro. */
export function ThemeToggle() {
  const { tone, theme, setTheme } = useAppearance();
  const dark = theme === "dark";
  const pathname = usePathname();

  useLayoutEffect(restoreAppearance, []);

  // La barra del navegador del teléfono toma el color del encabezado; al salir del panel vuelve a como estaba.
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const before = meta?.getAttribute("content");
    if (!meta || !before) return;
    meta.setAttribute("content", getComputedStyle(document.documentElement).getPropertyValue("--surface").trim());
    return () => meta.setAttribute("content", before);
  }, [tone, theme, pathname]);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Modo oscuro"
      title={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-pos-ink transition-colors hover:bg-pos-fill hover:text-pos-link"
    >
      {/* Se elige por CSS para que el icono correcto salga desde el primer pintado. */}
      <Sun aria-hidden className="h-[22px] w-[22px] in-data-[theme=dark]:hidden" strokeWidth={1.8} />
      <Moon aria-hidden className="hidden h-[22px] w-[22px] in-data-[theme=dark]:block" strokeWidth={1.8} />
    </button>
  );
}
