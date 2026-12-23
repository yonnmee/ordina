"use client";

import { CircleQuestionMark, X } from "lucide-react";
import { useState } from "react";
import { LogoutButton } from "./logout-button";
import { Card, CardTitle } from "./ui";

const TIPS = [
  ["Abrir turno", "Ajustes → escribe quién abre y el fondo inicial."],
  ["Registrar venta", "Ventas → toca los productos, elige canal y pago, y confirma."],
  ["Anular", "Ventas y gastos no se borran: se anulan con un motivo."],
  ["Cerrar el día", "Reportes → cuenta el efectivo, escríbelo y confirma el cierre."],
];

function Tips() {
  return (
    <ul className="flex flex-col gap-2.5">
      {TIPS.map(([t, d]) => (
        <li key={t} className="text-sm text-pos-slate">
          <span className="font-semibold text-pos-ink">{t}:</span> {d}
        </li>
      ))}
    </ul>
  );
}

/** Computadora: botón de ayuda del menú lateral. */
export function SupportButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const Icon = open ? X : CircleQuestionMark;
  return (
    <>
      <button type="button" aria-expanded={open} aria-controls="soporte" onClick={() => setOpen((v) => !v)} className={className}>
        <Icon aria-hidden className="h-5 w-5 shrink-0" strokeWidth={1.8} />
        Soporte
      </button>
      {open && (
        <div id="soporte" className="fixed bottom-6 left-56 z-50 w-80 rounded-card border border-pos-edge bg-pos-card p-5 text-pos-ink shadow-float">
          <p className="mb-3 font-semibold">Ayuda rápida</p>
          <Tips />
        </div>
      )}
    </>
  );
}

/** Móvil y tableta: la ayuda y el cierre de sesión van al final de Ajustes, para no tapar la barra inferior. */
export function MobileHelp() {
  return (
    <div className="flex flex-col gap-4 lg:hidden">
      <Card>
        <CardTitle>Ayuda rápida</CardTitle>
        <div className="px-5 pt-2 pb-5">
          <Tips />
        </div>
      </Card>
      <Card>
        <LogoutButton className="flex h-14 w-full items-center justify-center gap-2 rounded-card text-sm font-medium text-pos-ink" />
      </Card>
    </div>
  );
}
