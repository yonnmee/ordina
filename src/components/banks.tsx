"use client";

import { Pencil } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { BankAccount } from "@/lib/types";
import { Alert, Badge, Button, Card, CardTitle, cx, Empty, Field, Input, Modal, Select, useToast } from "./ui";

const TYPE_LABEL: Record<string, string> = { ahorro: "Ahorro", corriente: "Corriente" };

export function useBanks() {
  const [banks, setBanks] = useState<BankAccount[]>([]);
  const [editable, setEditable] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    try {
      const d = await api<{ banks: BankAccount[]; editable: boolean }>("/api/banks");
      setBanks(d.banks);
      setEditable(d.editable);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);
  return { banks, editable, error, loading, reload };
}

/** Una línea con los datos de la cuenta, para dictarla al cliente. */
export function bankDetails(b: BankAccount): string {
  return [
    b.account_type ? `Cuenta de ${TYPE_LABEL[b.account_type]?.toLowerCase() ?? b.account_type}` : null,
    b.account_number,
    b.account_holder,
    b.holder_id ? `Céd./RNC ${b.holder_id}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Elegir a qué banco llegó la transferencia (Banreservas / Popular). */
export function BankPicker({
  banks,
  value,
  onChange,
  error,
}: {
  banks: BankAccount[];
  value: string;
  onChange: (id: string) => void;
  error?: string | null;
}) {
  const active = banks.filter((b) => b.is_active);
  const selected = active.find((b) => b.id === value);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-medium text-pos-slate">Banco de la transferencia</p>
      {error ? (
        <p className="text-xs text-pos-ink">{error}</p>
      ) : active.length === 0 ? (
        <p className="text-xs text-pos-slate">No hay bancos activos. Actívalos en Ajustes.</p>
      ) : (
        <div role="radiogroup" aria-label="Banco de la transferencia" className="grid grid-cols-2 gap-2">
          {active.map((b) => {
            const on = b.id === value;
            return (
              <button
                key={b.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange(b.id)}
                className={cx(
                  "h-11 rounded-xl border px-3 text-sm font-medium transition-colors",
                  on ? "border-pos-brand bg-pos-brand-soft font-semibold text-pos-brand-ink" : "border-pos-line bg-pos-card text-pos-ink hover:border-pos-slate/50",
                )}
              >
                {b.bank_name}
              </button>
            );
          })}
        </div>
      )}
      {selected && bankDetails(selected) && <p className="text-xs break-words text-pos-slate">{bankDetails(selected)}</p>}
    </div>
  );
}

/** AJUSTES: datos de las cuentas de banco. */
export function BankManager() {
  const { banks, editable, error, loading, reload } = useBanks();
  const [editing, setEditing] = useState<BankAccount | null>(null);
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);
  const toast = useToast();

  async function addBank() {
    const name = newName.trim();
    if (!name) return;
    setAdding(true);
    try {
      await api("/api/banks", { body: { bank_name: name } });
      setNewName("");
      toast.show(`${name} agregado. Completa los datos de la cuenta con Editar.`);
      await reload();
    } catch (e) {
      toast.show((e as Error).message);
    } finally {
      setAdding(false);
    }
  }

  return (
    <Card className="min-w-0">
      <CardTitle>Cuentas de banco</CardTitle>
      {!editable && (
        <div className="px-5 pt-4">
          <Alert>
            Para guardar los datos de las cuentas falta correr <code>db/migrations/009_multitenant.sql</code> en la base de datos.
          </Alert>
        </div>
      )}
      {error ? (
        <div className="p-5">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : loading ? (
        <Empty>Cargando…</Empty>
      ) : (
        <ul className="divide-y divide-pos-line">
          {banks.length === 0 && (
            <li className="px-5 py-6 text-center text-sm text-pos-slate">
              Aún no tienes bancos. Agrega uno para recibir transferencias y elegirlo al cobrar.
            </li>
          )}
          {banks.map((b) => (
            <li key={b.id} className="flex items-center gap-3 px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  {b.bank_name} {!b.is_active && <Badge muted>Inactivo</Badge>}
                </p>
                <p className="text-xs break-words text-pos-slate">{bankDetails(b) || "Sin datos de cuenta todavía."}</p>
              </div>
              <Button size="sm" variant="outline" disabled={!editable} onClick={() => setEditing(b)}>
                <Pencil aria-hidden /> Editar
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex gap-2 border-t border-pos-line p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void addBank();
        }}
      >
        <Input aria-label="Nombre del banco" placeholder="Nombre del banco" value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={80} disabled={!editable} />
        <Button type="submit" variant="outline" disabled={!editable || adding || !newName.trim()}>
          {adding ? "Agregando…" : "+ Agregar"}
        </Button>
      </form>
      <BankDialog
        bank={editing}
        onClose={() => setEditing(null)}
        onSaved={async () => {
          const name = editing?.bank_name;
          setEditing(null);
          toast.show(`Datos de ${name} guardados`);
          await reload();
        }}
      />
      {toast.node}
    </Card>
  );
}

function BankDialog({ bank, onClose, onSaved }: { bank: BankAccount | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [holder, setHolder] = useState("");
  const [number, setNumber] = useState("");
  const [type, setType] = useState("");
  const [holderId, setHolderId] = useState("");
  const [active, setActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (bank) {
      setHolder(bank.account_holder ?? "");
      setNumber(bank.account_number ?? "");
      setType(bank.account_type ?? "");
      setHolderId(bank.holder_id ?? "");
      setActive(bank.is_active);
      setError(null);
    }
  }, [bank]);

  return (
    <Modal open={!!bank} title={bank ? `Cuenta ${bank.bank_name}` : ""} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (number.trim() && !/^[0-9\- ]{4,40}$/.test(number.trim())) return setError("El número de cuenta solo puede tener números y guiones.");
          setBusy(true);
          setError(null);
          try {
            await api(`/api/banks/${encodeURIComponent(bank!.id)}`, {
              method: "PUT",
              body: {
                account_holder: holder.trim() || null,
                account_number: number.trim() || null,
                account_type: type || null,
                holder_id: holderId.trim() || null,
                is_active: active,
              },
            });
            await onSaved();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Titular de la cuenta">
          {(id) => <Input id={id} value={holder} onChange={(e) => setHolder(e.target.value)} maxLength={120} placeholder="Nombre como aparece en el banco" />}
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Número de cuenta">
            {(id) => <Input id={id} inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value)} maxLength={40} placeholder="000-000000-0" />}
          </Field>
          <Field label="Tipo de cuenta">
            {(id) => (
              <Select id={id} value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">Sin indicar</option>
                <option value="ahorro">Ahorro</option>
                <option value="corriente">Corriente</option>
              </Select>
            )}
          </Field>
        </div>
        <Field label="Cédula o RNC (opcional)">
          {(id) => <Input id={id} value={holderId} onChange={(e) => setHolderId(e.target.value)} maxLength={30} />}
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4 accent-pos-ink" />
          Mostrar este banco al cobrar por transferencia
        </label>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Guardando…" : "Guardar"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
