"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type ColumnDef<K extends string> = { key: K; label: string; width: number; min: number; align?: "right" };

const MAX_WIDTH = 480;
const KEY_STEP = 10;

/** Anchos de columna ajustables; se recuerdan en este navegador con `storageKey`. */
export function useColumnWidths<K extends string>(storageKey: string, columns: readonly ColumnDef<K>[]) {
  const [custom, setCustom] = useState<Partial<Record<K, number>>>({});

  // Se lee después de montar para que el HTML del servidor y el del navegador coincidan.
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "null");
      if (!saved || typeof saved !== "object") return;
      const valid: Partial<Record<K, number>> = {};
      for (const c of columns) {
        const w = (saved as Record<string, unknown>)[c.key];
        if (typeof w === "number" && Number.isFinite(w)) valid[c.key] = clampWidth(w, c.min);
      }
      setCustom(valid);
    } catch {
      // Sin almacenamiento o dato dañado: se usan los anchos normales.
    }
  }, [storageKey, columns]);

  const update = useCallback(
    (next: Partial<Record<K, number>>) => {
      setCustom(next);
      try {
        if (Object.keys(next).length === 0) localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Sin almacenamiento, el ajuste dura hasta recargar.
      }
    },
    [storageKey],
  );

  const widthOf = (c: ColumnDef<K>) => custom[c.key] ?? c.width;
  return {
    widthOf,
    total: columns.reduce((sum, c) => sum + widthOf(c), 0),
    customized: Object.keys(custom).length > 0,
    setWidth: (c: ColumnDef<K>, width: number) => update({ ...custom, [c.key]: clampWidth(width, c.min) }),
    resetColumn: (c: ColumnDef<K>) => {
      const next = { ...custom };
      delete next[c.key];
      update(next);
    },
    resetAll: () => update({}),
  };
}

function clampWidth(width: number, min: number) {
  return Math.round(Math.max(min, Math.min(MAX_WIDTH, width)));
}

/** Borde derecho del encabezado: se arrastra, se mueve con ← → y doble clic lo devuelve a su ancho normal. */
export function ColumnResizer({
  label,
  width,
  min,
  onResize,
  onReset,
}: {
  label: string;
  width: number;
  min: number;
  onResize: (width: number) => void;
  onReset: () => void;
}) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      aria-label={`Ajustar ancho de ${label}`}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={MAX_WIDTH}
      tabIndex={0}
      title="Arrastra para ajustar; doble clic para restablecer"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, width };
      }}
      onPointerMove={(e) => {
        if (drag.current) onResize(drag.current.width + e.clientX - drag.current.x);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        onResize(width + (e.key === "ArrowRight" ? KEY_STEP : -KEY_STEP));
      }}
      className="group/resize absolute inset-y-0 right-0 z-10 flex w-2.5 cursor-col-resize touch-none justify-end select-none focus-visible:outline-offset-0"
    >
      <span aria-hidden className="my-2 w-px bg-pos-slate/25 transition-colors group-hover/resize:my-0 group-hover/resize:w-0.5 group-hover/resize:bg-pos-blue group-active/resize:my-0 group-active/resize:w-0.5 group-active/resize:bg-pos-blue" />
    </span>
  );
}
