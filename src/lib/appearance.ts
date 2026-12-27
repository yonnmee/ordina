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

/**
 * Va en línea en <head>: pone los atributos en <html> antes del primer pintado, sin parpadeo y sin volver
 * dinámicas las páginas públicas. El blanco y el claro (por defecto) no llevan atributo.
 */
export const APPEARANCE_SCRIPT = `(function(){try{var d=document.documentElement,t=localStorage.getItem("${TONE_KEY}");if(${JSON.stringify(
  TONES.map((t) => t.value).filter((v) => v !== "blanco"),
)}.indexOf(t)>=0)d.setAttribute("data-tone",t);if(localStorage.getItem("${THEME_KEY}")==="dark")d.setAttribute("data-theme","dark")}catch(e){}})()`;
