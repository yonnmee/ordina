"use client";

import { ArrowRight, Check, Pencil, Play, Plus, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/client";
import { formatRD, parseRdToCents } from "@/lib/money";
import { formatBusinessDate, formatDateTime } from "@/lib/time";
import { AlertSettings } from "./alert-settings";
import { BankManager } from "./banks";
import { useBusiness } from "./business-context";
import { BusinessSettings } from "./business-settings";
import { CategoryManager } from "./categories";
import { IntegrationSettings } from "./integration-settings";
import { useShift } from "./shift-context";
import { MobileHelp } from "./support";
import { Alert, Button, Card, CardTitle, Empty, Field, Input, MoneyInput } from "./ui";

export function ConfigView() {
  const { canManage } = useBusiness();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <ShiftPanel />
        {canManage && <AlertSettings />}
        {canManage && <BankManager />}
        {canManage && <CategoryManager kind="expense" />}
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        {canManage ? (
          <>
            <BusinessSettings />
            <IntegrationSettings />
          </>
        ) : (
          <Alert>Solo el dueño o un administrador puede cambiar los datos del negocio.</Alert>
        )}
        <MobileHelp />
      </div>
    </div>
  );
}

/** Apertura y estado del turno actual, con cuadre en vivo. */
export function ShiftPanel() {
  const { shift, totals, loading, refresh } = useShift();
  const [openedBy, setOpenedBy] = useState("");
  const [cash, setCash] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) {
    return (
      <Card>
        <CardTitle>Turno</CardTitle>
        <Empty>Cargando…</Empty>
      </Card>
    );
  }

  if (!shift || !totals) {
    return (
      <Card>
        <CardTitle>Abrir turno</CardTitle>
        <form
          className="flex flex-col gap-4 p-5"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            const cents = parseRdToCents(cash);
            if (!openedBy.trim()) return setError("Escribe quién abre el turno.");
            if (cents === null) return setError("Escribe el fondo inicial (puede ser 0; máximo 2 decimales).");
            setBusy(true);
            try {
              await api("/api/shifts", { body: { opened_by: openedBy.trim(), opening_cash_cents: cents } });
              setOpenedBy("");
              setCash("");
              await refresh();
            } catch (err) {
              setError((err as Error).message);
              await refresh();
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="text-sm text-pos-slate">No hay turno abierto. La fecha del turno será la de hoy en Santo Domingo.</p>
          <Field label="Abre">{(id) => <Input id={id} value={openedBy} onChange={(e) => setOpenedBy(e.target.value)} maxLength={100} />}</Field>
          <Field label="Fondo inicial en caja">{(id) => <MoneyInput id={id} value={cash} onChange={(e) => setCash(e.target.value)} />}</Field>
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" variant="primary" size="lg" disabled={busy} className="w-full">
            <Play aria-hidden /> {busy ? "Abriendo…" : "Abrir turno"}
          </Button>
        </form>
      </Card>
    );
  }

  const rows: [string, number][] = [
    ["Fondo inicial", totals.opening_cash_cents],
    ["Ventas en efectivo", totals.sales_cash_cents],
    ["Ventas por transferencia", totals.sales_transfer_cents],
    ["Gastos de caja", totals.expenses_cash_cents],
    ["Gastos por transferencia", totals.expenses_transfer_cents],
  ];
  return (
    <Card>
      <CardTitle
        action={
          <Button size="sm" variant="ghost" onClick={() => refresh()}>
            <RefreshCw aria-hidden /> Actualizar
          </Button>
        }
      >
        Turno activo
      </CardTitle>
      <div className="flex items-center gap-3 border-b border-pos-line px-5 py-4">
        <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-pos-ok" />
        <div>
          <p className="text-sm font-semibold">{formatBusinessDate(shift.business_date)} · Abierto</p>
          <p className="text-xs text-pos-slate">
            Abrió {shift.opened_by} · {formatDateTime(shift.opened_at)}
          </p>
        </div>
      </div>
      <dl className="divide-y divide-pos-line text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between px-5 py-2.5">
            <dt className="text-pos-slate">{label}</dt>
            <dd className="tabular-nums">{formatRD(value)}</dd>
          </div>
        ))}
        <div className="flex justify-between px-5 py-3 font-semibold">
          <dt>Efectivo esperado en caja</dt>
          <dd className="tabular-nums">{formatRD(totals.expected_cash_cents)}</dd>
        </div>
        <div className="flex justify-between px-5 py-3 font-semibold">
          <dt>Balance neto del día</dt>
          <dd className="tabular-nums">{formatRD(totals.net_balance_cents)}</dd>
        </div>
      </dl>
      <div className="border-t border-pos-line p-5">
        <Link
          href="/reporte"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-pos-brand text-sm font-semibold text-white transition-colors hover:bg-pos-brand-hover"
        >
          Ir a Reportes para cerrar el turno
          <ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
      </div>
    </Card>
  );
}
