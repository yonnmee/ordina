"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatDateTimeShort } from "@/lib/time";
import { Alert, Badge, Button, Card, CardTitle, Empty } from "./ui";

type Entry = { id: string; at: string; actor: string; role: string; label: string; detail: string | null };
const ROLE: Record<string, string> = { OWNER: "Dueño", ADMIN: "Admin", CASHIER: "Cajero" };

/** AJUSTES · historial de quién hizo qué (solo dueño y administrador). */
export function AuditLog() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (offset: number) => {
    setBusy(true);
    setError(null);
    try {
      const d = await api<{ entries: Entry[]; more: boolean }>(`/api/audit?offset=${offset}`);
      setEntries((prev) => (offset === 0 ? d.entries : [...(prev ?? []), ...d.entries]));
      setMore(d.more);
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  }, []);
  useEffect(() => {
    load(0);
  }, [load]);

  return (
    <Card>
      <CardTitle>Historial de actividad</CardTitle>
      <div className="flex flex-col gap-3 p-5">
        <p className="text-sm text-pos-slate">Quién anuló, cerró, cambió o configuró algo. No se puede editar ni borrar.</p>
        {error && <Alert tone="error">{error}</Alert>}
        {entries?.length === 0 && <Empty>Todavía no hay actividad anotada.</Empty>}
        <ul className="flex flex-col gap-2">
          {entries?.map((e) => (
            <li key={e.id} className="rounded-xl bg-pos-fill px-3.5 py-3">
              <p className="text-sm font-semibold break-words">{e.label}</p>
              {e.detail && <p className="text-sm break-words text-pos-slate">{e.detail}</p>}
              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-pos-slate">
                <span>{formatDateTimeShort(e.at)}</span>
                <span>{e.actor}</span>
                <Badge>{ROLE[e.role] ?? e.role}</Badge>
              </p>
            </li>
          ))}
        </ul>
        {more && (
          <Button type="button" disabled={busy} onClick={() => load(entries?.length ?? 0)}>
            {busy ? "Cargando…" : "Ver más"}
          </Button>
        )}
      </div>
    </Card>
  );
}
