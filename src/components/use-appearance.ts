"use client";

import { useSyncExternalStore } from "react";
import { MENU_HIDDEN_KEY, MENU_ICONS_KEY, SIZE_KEY, SIZES, THEME_KEY, TONE_KEY, TONES, type Size, type Theme, type Tone } from "@/lib/appearance";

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

function applyLayout(icons: boolean, hidden: boolean, size: number) {
  if (icons) root().setAttribute("data-menu", "icons");
  else root().removeAttribute("data-menu");
  root().toggleAttribute("data-menu-hidden", hidden);
  if (size !== 100 && (SIZES as readonly number[]).includes(size)) root().setAttribute("data-size", String(size));
  else root().removeAttribute("data-size");
  listeners.forEach((notify) => notify());
}

/** Vuelve a leer lo guardado (otra pestaña lo cambió, o React limpió <html> en desarrollo). */
export function restoreAppearance() {
  try {
    apply(localStorage.getItem(TONE_KEY), localStorage.getItem(THEME_KEY));
    applyLayout(localStorage.getItem(MENU_ICONS_KEY) === "1", localStorage.getItem(MENU_HIDDEN_KEY) === "1", Number(localStorage.getItem(SIZE_KEY)));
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

const layoutSnapshot = () => `${root().getAttribute("data-menu") === "icons" ? 1 : 0}|${root().hasAttribute("data-menu-hidden") ? 1 : 0}|${root().getAttribute("data-size") ?? 100}`;

/** Menú lateral y tamaño de la interfaz, recordados en este dispositivo. */
export function useLayoutPrefs() {
  const [icons, hidden, size] = useSyncExternalStore(subscribe, layoutSnapshot, () => "0|0|100").split("|").map(Number);
  const change = (key: string, value: string, next: { icons?: boolean; hidden?: boolean; size?: number }) => {
    save(key, value);
    applyLayout(next.icons ?? icons === 1, next.hidden ?? hidden === 1, next.size ?? size);
  };
  return {
    icons: icons === 1,
    hidden: hidden === 1,
    size: size as Size,
    setIcons: (on: boolean) => change(MENU_ICONS_KEY, on ? "1" : "0", { icons: on }),
    setHidden: (on: boolean) => change(MENU_HIDDEN_KEY, on ? "1" : "0", { hidden: on }),
    setSize: (next: Size) => change(SIZE_KEY, String(next), { size: next }),
  };
}
