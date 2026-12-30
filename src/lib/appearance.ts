// Apariencia del panel en este dispositivo: tono de color y modo claro/oscuro. No pasa por la API ni la base.
// Los colores de cada tono viven en globals.css; aquí solo los nombres.

export const TONES = [
  { value: "blanco", label: "Blanco Ordina", hint: "El de siempre" },
  { value: "piedra", label: "Piedra", hint: "Hueso mate" },
  { value: "pizarra", label: "Gris pizarra", hint: "Frío" },
  { value: "salvia", label: "Salvia", hint: "Menta mineral" },
] as const;

export type Tone = (typeof TONES)[number]["value"];
export type Theme = "light" | "dark";

export const TONE_KEY = "ordina:tono";
export const THEME_KEY = "ordina:tema";

/** Menú lateral (md en adelante): contraído a iconos y/u oculto. Tamaño: letra raíz, que agranda toda la interfaz. */
export const MENU_ICONS_KEY = "ordina:menu-iconos";
export const MENU_HIDDEN_KEY = "ordina:menu-oculto";
export const SIZE_KEY = "ordina:tamano";
export const SIZES = [90, 100, 110, 125] as const;
export type Size = (typeof SIZES)[number];

/**
 * Va en línea en <head>: pone los atributos en <html> antes del primer pintado, sin parpadeo y sin volver
 * dinámicas las páginas públicas. Lo que viene por defecto (blanco, claro, menú completo, 100 %) no lleva atributo.
 * El efecto de cada atributo, solo dentro del panel, está en globals.css.
 */
export const APPEARANCE_SCRIPT = `(function(){try{var d=document.documentElement,t=localStorage.getItem("${TONE_KEY}");if(${JSON.stringify(
  TONES.map((t) => t.value).filter((v) => v !== "blanco"),
)}.indexOf(t)>=0)d.setAttribute("data-tone",t);if(localStorage.getItem("${THEME_KEY}")==="dark")d.setAttribute("data-theme","dark");if(localStorage.getItem("${MENU_ICONS_KEY}")==="1")d.setAttribute("data-menu","icons");if(localStorage.getItem("${MENU_HIDDEN_KEY}")==="1")d.setAttribute("data-menu-hidden","");var s=Number(localStorage.getItem("${SIZE_KEY}"));if(s!==100&&${JSON.stringify(SIZES)}.indexOf(s)>=0)d.setAttribute("data-size",s)}catch(e){}})()`;
