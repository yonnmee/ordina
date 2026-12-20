"use client";

import { useState } from "react";

const TIPS = [
  ["Abrir turno", "CONFIGURACIÓN → escribe quién abre y el fondo inicial."],
  ["Registrar venta", "VENTA → toca los productos, elige canal y pago, y confirma."],
  ["Anular", "Ventas y gastos no se borran: se anulan con un motivo."],
  ["Cerrar el día", "REPORTE → cuenta el efectivo, escríbelo y confirma el cierre."],
];

export function SupportPill() {
  const [open, setOpen] = useState(false);
  return (
    <div className="no-print fixed right-4 bottom-4 z-40 flex flex-col items-end gap-2 sm:right-6 sm:bottom-6">
      {open && (
        <div id="soporte" className="w-72 rounded-2xl border border-pos-slate/25 bg-pos-card p-4 shadow-xl">
          <p className="mb-2 text-sm font-semibold">Ayuda rápida</p>
          <ul className="flex flex-col gap-2">
            {TIPS.map(([t, d]) => (
              <li key={t} className="text-xs text-pos-slate">
                <span className="font-semibold text-pos-ink">{t}:</span> {d}
              </li>
            ))}
          </ul>
        </div>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls="soporte"
        onClick={() => setOpen((v) => !v)}
        aria-label="Soporte"
        className="flex items-center gap-2 rounded-full border border-pos-ice bg-pos-header p-3 text-xs sm:px-4 sm:py-2.5 font-semibold tracking-[0.1em] text-white shadow-lg transition-colors hover:bg-pos-slate"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01" strokeLinecap="round" />
        </svg>
        <span className="hidden sm:inline">SOPORTE</span>
      </button>
    </div>
  );
}
