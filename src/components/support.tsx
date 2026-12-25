"use client";

import { CircleQuestionMark } from "lucide-react";
import { useState } from "react";
import { LogoutButton } from "./logout-button";
import { Card, CardTitle, Modal } from "./ui";

const TIPS = [
  ["Abrir turno", "Flujo de caja → escribe quién abre y el fondo inicial."],
  ["Registrar venta", "Inicio → botón Venta → toca los productos, elige canal y pago, y confirma."],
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

/** Botón de ayuda del menú de la cuenta. */
export function SupportButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={className}>
        <CircleQuestionMark aria-hidden className="h-[18px] w-[18px] shrink-0 text-pos-slate" strokeWidth={1.8} />
        Soporte
      </button>
      <Modal open={open} title="Ayuda rápida" onClose={() => setOpen(false)}>
        <Tips />
      </Modal>
    </>
  );
}

/** Móvil: la ayuda y el cierre de sesión van al final de Ajustes, para no tapar la barra inferior. */
export function MobileHelp() {
  return (
    <div className="flex flex-col gap-4 md:hidden">
      <Card>
        <CardTitle>Ayuda rápida</CardTitle>
        <div className="p-5">
          <Tips />
        </div>
      </Card>
      <Card>
        <LogoutButton className="flex h-14 w-full items-center justify-center gap-2 rounded-card text-sm font-medium text-pos-ink" />
      </Card>
    </div>
  );
}
