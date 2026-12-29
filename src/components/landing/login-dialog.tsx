"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Button, Modal } from "../ui";

const OpenLogin = createContext<() => void>(() => {});

/** Guarda la ventana de inicio de sesión; la abre cualquier <LoginButton> que esté adentro. */
export function LoginDialog({ form, initialOpen, children }: { form: ReactNode; initialOpen: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <OpenLogin value={() => setOpen(true)}>
      {children}
      <Modal open={open} title="Inicia sesión" onClose={() => setOpen(false)}>
        {form}
      </Modal>
    </OpenLogin>
  );
}

export function LoginButton({ size, className }: { size?: "md" | "lg"; className?: string }) {
  const openLogin = useContext(OpenLogin);
  return (
    <Button type="button" variant="primary" size={size} aria-haspopup="dialog" onClick={openLogin} className={className}>
      INGRESAR
    </Button>
  );
}
