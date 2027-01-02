"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Modal } from "../ui";

const OpenLogin = createContext<() => void>(() => {});

/** Guarda la ventana de inicio de sesión; la abre cualquier <LoginButton> que esté adentro. */
export function LoginDialog({ form, initialOpen, children }: { form: ReactNode; initialOpen: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <OpenLogin value={() => setOpen(true)}>
      {children}
      <Modal open={open} title="Acceder" onClose={() => setOpen(false)}>
        {form}
      </Modal>
    </OpenLogin>
  );
}

export function LoginButton({ className }: { className: string }) {
  const openLogin = useContext(OpenLogin);
  return (
    <button type="button" aria-haspopup="dialog" onClick={openLogin} className={className}>
      Acceder
    </button>
  );
}
