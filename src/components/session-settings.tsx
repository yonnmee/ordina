"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatDateTimeShort } from "@/lib/time";
import { Alert, Badge, Button, Card, CardTitle, Modal } from "./ui";

type Device = { id: string; label: string; created_at: string; last_seen_at: string };

/** AJUSTES · los dispositivos donde se entró a la cuenta (se pueden cerrar uno por uno) y el cierre de todas las sesiones. */
export function SessionSettings() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [closing, setClosing] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<{ devices: Device[]; current: string | null }>("/api/auth/devices");
      setDevices(d.devices);
      setCurrent(d.current);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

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

  async function closeOne(device: Device) {
    setClosing(device.id);
    setError(null);
    try {
      const d = await api<{ signed_out: boolean }>(`/api/auth/devices/${device.id}`, { method: "DELETE" });
      if (d.signed_out) {
        window.location.href = "/login?entrar=1";
        return;
      }
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
    setClosing(null);
  }

  return (
    <Card>
      <CardTitle>Seguridad de tu cuenta</CardTitle>
      <div className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Dispositivos</h3>
          {devices === null && !error && <p className="text-sm text-pos-slate">Cargando…</p>}
          {devices?.length === 0 && <p className="text-sm text-pos-slate">Todavía no hay dispositivos en la lista. Aparecerán al volver a entrar.</p>}
          {devices?.map((d) => (
            <div key={d.id} className="flex items-center justify-between gap-3 rounded-xl bg-pos-fill px-3.5 py-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  {d.label}
                  {d.id === current && <Badge tone="ok">Este dispositivo</Badge>}
                </p>
                <p className="text-xs text-pos-slate">Último uso: {formatDateTimeShort(d.last_seen_at)}</p>
              </div>
              <Button type="button" size="sm" disabled={closing === d.id} onClick={() => closeOne(d)}>
                {closing === d.id ? "Cerrando…" : "Cerrar sesión"}
              </Button>
            </div>
          ))}
          <p className="text-xs text-pos-slate">
            Las sesiones abiertas antes de esta actualización no salen aquí. «Cerrar todas las sesiones» las cierra también.
          </p>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-col gap-2 border-t border-pos-line pt-4">
          <p className="text-sm text-pos-slate">¿Perdiste un teléfono o dejaste tu cuenta abierta en otro equipo? Ciérrala en todos a la vez.</p>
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
      </div>
      <Modal open={open} title="Cerrar todas las sesiones" onClose={() => setOpen(false)}>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-pos-slate">
            Tu cuenta saldrá de todos los equipos, también de este, y al volver a entrar se pedirá un código por correo. Lo que alguien esté
            escribiendo sin guardar se pierde. Si crees que alguien sabe tu contraseña, cámbiala también.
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
