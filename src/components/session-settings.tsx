"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { Alert, Button, Card, CardTitle, Modal } from "./ui";

/** AJUSTES · cierra la sesión de la persona en todos sus equipos. */
export function SessionSettings() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function closeAll() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/logout/all", { method: "POST" });
      window.location.href = "/login?entrar=1";
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardTitle>Seguridad de tu cuenta</CardTitle>
      <div className="flex flex-col gap-4 p-5">
        <p className="text-sm text-pos-slate">
          ¿Perdiste un teléfono o dejaste tu cuenta abierta en otro equipo? Ciérrala en todos a la vez.
        </p>
        <Button
          type="button"
          onClick={() => {
            setError(null);
            setOpen(true);
          }}
        >
          Cerrar todas las sesiones
        </Button>
      </div>
      <Modal open={open} title="Cerrar todas las sesiones" onClose={() => setOpen(false)}>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-pos-slate">
            Tu cuenta saldrá de todos los equipos, también de este, y tendrás que volver a entrar. Lo que alguien esté escribiendo sin guardar se
            pierde. Si crees que alguien sabe tu contraseña, cámbiala también.
          </p>
          {error && <Alert tone="error">{error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="danger" disabled={busy} onClick={closeAll}>
              {busy ? "Cerrando…" : "Cerrar todas"}
            </Button>
          </div>
        </div>
      </Modal>
    </Card>
  );
}
