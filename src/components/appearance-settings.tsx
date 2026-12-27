"use client";

import { Check } from "lucide-react";
import { TONES } from "@/lib/appearance";
import { Card, CardTitle, cx } from "./ui";
import { useAppearance } from "./use-appearance";

/** AJUSTES · tono de color del panel, guardado en este dispositivo. */
export function AppearanceSettings() {
  const { tone, theme, setTone } = useAppearance();
  return (
    <Card>
      <CardTitle>Apariencia</CardTitle>
      <div className="@container flex flex-col gap-3 p-5">
        <p className="text-sm text-pos-slate">Elige el tono de color. Se guarda solo en este equipo.</p>
        {theme === "dark" && <p className="text-sm font-medium text-pos-ink">Estás en modo oscuro: el tono se verá al volver al modo claro.</p>}
        <fieldset className="grid grid-cols-2 gap-3 @lg:grid-cols-4">
          <legend className="sr-only">Tono de color</legend>
          {TONES.map((t) => {
            const active = tone === t.value;
            return (
              <label
                key={t.value}
                className={cx(
                  "flex cursor-pointer flex-col gap-2 rounded-2xl border p-2 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-pos-brand",
                  active ? "border-pos-brand ring-1 ring-pos-brand" : "border-pos-edge hover:border-pos-brand",
                )}
              >
                <input type="radio" name="tono" value={t.value} checked={active} onChange={() => setTone(t.value)} className="sr-only" />
                {/* Vista en miniatura: menú, lienzo, una tarjeta con un campo y el botón azul. */}
                <span aria-hidden data-swatch={t.value} className="flex h-20 overflow-hidden rounded-lg border border-(--sw-edge) bg-(--sw-bg)">
                  <span className="w-1/5 border-r border-(--sw-edge) bg-(--sw-card)" />
                  <span className="flex flex-1 items-stretch p-2">
                    <span className="flex flex-1 flex-col justify-between rounded-md border border-(--sw-edge) bg-(--sw-card) p-1.5">
                      <span className="h-3 rounded border border-(--sw-edge) bg-(--sw-input)" />
                      <span className="h-3 w-1/2 self-end rounded bg-pos-brand" />
                    </span>
                  </span>
                </span>
                <span className="flex items-start justify-between gap-1 px-1">
                  <span className="min-w-0">
                    <span className="block text-sm leading-tight font-semibold text-pos-ink">{t.label}</span>
                    <span className="block text-xs text-pos-slate">{t.hint}</span>
                  </span>
                  {active && <Check aria-hidden className="h-4 w-4 shrink-0 text-pos-link" strokeWidth={2.6} />}
                </span>
              </label>
            );
          })}
        </fieldset>
      </div>
    </Card>
  );
}
