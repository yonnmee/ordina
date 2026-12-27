"use client";

import { useSyncExternalStore } from "react";
import { THEME_KEY, TONE_KEY, TONES, type Theme, type Tone } from "@/lib/appearance";

// Lo que manda son los atributos de <html>; localStorage los conserva para la próxima visita.
const listeners = new Set<() => void>();
const root = () => document.documentElement;

function apply(tone: string | null, theme: string | null) {
  if (tone && tone !== "blanco" && TONES.some((t) => t.value === tone)) root().setAttribute("data-tone", tone);
  else root().removeAttribute("data-tone");
  if (theme === "dark") root().setAttribute("data-theme", "dark");
  else root().removeAttribute("data-theme");
  listeners.forEach((notify) => notify());
}

/** Vuelve a leer lo guardado (otra pestaña lo cambió, o React limpió <html> en desarrollo). */
export function restoreAppearance() {
  try {
    apply(localStorage.getItem(TONE_KEY), localStorage.getItem(THEME_KEY));
  } catch {
    // Sin almacenamiento (modo privado estricto): se queda con lo que haya en pantalla.
  }
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", restoreAppearance);
  return () => {
    listeners.delete(notify);
    if (!listeners.size) window.removeEventListener("storage", restoreAppearance);
  };
}

const snapshot = () => `${root().getAttribute("data-tone") ?? "blanco"}|${root().getAttribute("data-theme") ?? "light"}`;

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Se aplica igual, solo que no se recuerda.
  }
}

export function useAppearance() {
  // El servidor no sabe la elección: pinta los valores por defecto y React los corrige al hidratar.
  const [tone, theme] = useSyncExternalStore(subscribe, snapshot, () => "blanco|light").split("|") as [Tone, Theme];
  return {
    tone,
    theme,
    setTone: (next: Tone) => {
      save(TONE_KEY, next);
      apply(next, root().getAttribute("data-theme"));
    },
    setTheme: (next: Theme) => {
      save(THEME_KEY, next);
      apply(root().getAttribute("data-tone"), next);
    },
  };
}
