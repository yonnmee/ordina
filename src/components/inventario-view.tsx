"use client";

import { ArrowDown, ArrowUp, ClipboardCheck, Package, PackageX, Plus, RefreshCw, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNewParam } from "./new-menu";
import { isLow } from "@/lib/business";
import { api } from "@/lib/client";
import { MOVEMENT_LABEL, unitLabel } from "@/lib/labels";
import { formatRD, parseRdToCents } from "@/lib/money";
import { formatQty, parseQty } from "@/lib/quantity";
import { formatDateTime } from "@/lib/time";
import type { ScanResult } from "@/lib/scan-types";
import type { InventoryItem, InventoryMovement } from "@/lib/types";
import { ScanButton, useScanEnabled } from "./document-scan";
import { InventoryScanReview } from "./scan-review";
import { Alert, Button, Card, CardTitle, cx, Empty, Field, Input, Kpi, Modal, MoneyInput, Segmented, Select, useToast, SearchInput } from "./ui";
import { useApi } from "./use-api";

type Filter = "all" | "low";
type Kind = "purchase" | "waste" | "adjustment";

const KIND_OPTIONS: { value: Kind; label: string }[] = [
  { value: "purchase", label: "Entrada" },
  { value: "waste", label: "Salida" },
  { value: "adjustment", label: "Conteo físico" },
];

const UNITS = [
  { value: "lb", label: "Libras (lb)" },
  { value: "kg", label: "Kilos (kg)" },
  { value: "l", label: "Litros (L)" },
  { value: "unit", label: "Unidades" },
  { value: "oz", label: "Onzas (oz)" },
  { value: "g", label: "Gramos (g)" },
];

function qtyWithUnit(value: number, unit: string) {
  return `${formatQty(value)} ${unitLabel(unit)}`;
}

/** Barra discreta: existencia frente al doble del mínimo. */
function StockBar({ item }: { item: InventoryItem }) {
  if (item.min_stock_qty <= 0) return null;
  const pct = Math.max(0, Math.min(100, (item.stock_qty / (item.min_stock_qty * 2)) * 100));
  return (
    <div className="mt-1.5 h-1 w-24 overflow-hidden rounded-full bg-pos-line" aria-hidden>
      <div className={cx("h-full rounded-full", isLow(item) ? "bg-pos-warn" : "bg-pos-brand")} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Se vendió más de lo que había anotado. */
function Oversold({ item }: { item: InventoryItem }) {
  return item.stock_qty < 0 ? <p className="mt-1 text-xs text-pos-amber-ink">Se vendió más de lo anotado. Registra la entrada que falta o haz un conteo.</p> : null;
}

const NO_ITEMS: InventoryItem[] = [];
const NO_MOVEMENTS: InventoryMovement[] = [];

export function InventarioView() {
  const toast = useToast();
  const { data, loading, error: loadError, reload: load } = useApi<{ items: InventoryItem[]; movements: InventoryMovement[] }>("/api/inventory");
  const items = data?.items ?? NO_ITEMS;
  const movements = data?.movements ?? NO_MOVEMENTS;
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [moving, setMoving] = useState<{ item: InventoryItem; kind: Kind } | null>(null);
  const [creating, setCreating] = useState(false);
  const [scanned, setScanned] = useState<Extract<ScanResult, { target: "inventory" }> | null>(null);
  const scanEnabled = useScanEnabled();
  useNewParam(() => setCreating(true));

  const activeItems = items.filter((i) => i.status === "active");
  const low = activeItems.filter(isLow);
  const empty = activeItems.filter((i) => i.stock_qty <= 0);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((i) => (filter === "all" || isLow(i)) && (!q || i.name.toLowerCase().includes(q)))
      .sort((a, b) => Number(b.status === "active") - Number(a.status === "active") || Number(isLow(b)) - Number(isLow(a)) || a.name.localeCompare(b.name, "es"));
  }, [items, search, filter]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput label="Buscar insumos" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="flex flex-col gap-3 min-[400px]:flex-row">
          <div className="min-[400px]:flex-1 sm:w-60">
            <Segmented<Filter>
              label="Filtrar insumos"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "Todos" },
                { value: "low", label: `Stock bajo (${low.length})` },
              ]}
            />
          </div>
          <ScanButton target="inventory" onResult={(r) => r.target === "inventory" && setScanned(r)} label="Escanear factura" size="md" className="whitespace-nowrap" />
          <Button variant="primary" onClick={() => setCreating(true)} className="whitespace-nowrap">
            <Plus aria-hidden /> Nuevo insumo
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Kpi icon={Package} label="Insumos activos" value={String(activeItems.length)} />
        <Kpi tone={low.length ? "amber" : "neutral"} icon={TriangleAlert} label="En o bajo el mínimo" value={String(low.length)} sub={low.length ? "Conviene reponer" : "Todo en orden"} />
        <Kpi icon={PackageX} label="Sin existencias" value={String(empty.length)} />
      </div>

      {low.length > 0 && (
        <div role="status" className="flex items-start gap-3 rounded-card bg-pos-amber-soft px-4 py-3.5 text-sm">
          <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-pos-amber-ink" />
          <p className="text-pos-amber-ink">
            <span className="font-semibold">Stock bajo:</span>{" "}
            <span>
              {low
                .slice(0, 6)
                .map((i) => i.name)
                .join(", ")}
              {low.length > 6 ? ` y ${low.length - 6} más` : ""}.
            </span>
          </p>
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1fr)_21.25rem]">
        <Card className="min-w-0">
          <CardTitle
            action={
              <Button size="sm" variant="ghost" onClick={() => load()}>
                <RefreshCw aria-hidden /> Actualizar
              </Button>
            }
          >
            Existencias
          </CardTitle>
          {loadError ? (
            <div className="flex flex-col items-start gap-3 p-5">
              <Alert tone="error">{loadError}</Alert>
              <Button size="sm" onClick={() => load()}>
                Reintentar
              </Button>
            </div>
          ) : loading ? (
            <Empty>Cargando inventario…</Empty>
          ) : visible.length === 0 ? (
            <Empty>{items.length ? "Ningún insumo coincide con el filtro." : scanEnabled ? "Todavía no hay insumos. Escanea una factura de compra y Ordina los crea, o usa Nuevo insumo." : "Todavía no hay insumos. Crea el primero con Nuevo insumo."}</Empty>
          ) : (
            <>
            <ul className="divide-y divide-pos-line md:hidden">
              {visible.map((i) => {
                const inactive = i.status !== "active";
                return (
                  <li key={i.id} className={cx("flex flex-col gap-3 px-5 py-4", inactive && "text-pos-slate")}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-pos-ink">{i.name}</p>
                          {inactive && <span className="rounded-full border border-pos-edge px-2 py-0.5 text-[11px]">Inactivo</span>}
                        </div>
                        <p className="mt-0.5 text-xs text-pos-slate tabular-nums">
                          Mínimo {i.min_stock_qty > 0 ? qtyWithUnit(i.min_stock_qty, i.unit) : "—"}
                        </p>
                        <StockBar item={i} />
                        <Oversold item={i} />
                      </div>
                      <p className="shrink-0 text-right text-lg font-bold whitespace-nowrap text-pos-ink tabular-nums">{qtyWithUnit(i.stock_qty, i.unit)}</p>
                    </div>
                    {!inactive && (
                      <div className="grid grid-cols-3 gap-1.5">
                        <Button size="sm" variant="soft" onClick={() => setMoving({ item: i, kind: "purchase" })}>
                          <ArrowDown aria-hidden /> Entrada
                        </Button>
                        <Button size="sm" onClick={() => setMoving({ item: i, kind: "waste" })}>
                          <ArrowUp aria-hidden /> Salida
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setMoving({ item: i, kind: "adjustment" })}>
                          <ClipboardCheck aria-hidden /> Conteo
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[680px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-pos-slate">
                    <th className="px-5 py-2.5 font-medium">Insumo</th>
                    <th className="px-3 py-2.5 font-medium">Unidad</th>
                    <th className="px-3 py-2.5 text-right font-medium">Disponible</th>
                    <th className="px-3 py-2.5 text-right font-medium">Mínimo</th>
                    <th className="px-5 py-2.5 text-right font-medium">Registrar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-pos-line">
                  {visible.map((i) => {
                    const inactive = i.status !== "active";
                    return (
                      <tr key={i.id} className={inactive ? "text-pos-slate" : ""}>
                        <td className="max-w-[240px] px-5 py-3">
                          <div className="flex items-center gap-2">
                            <p className="truncate font-semibold text-pos-ink">{i.name}</p>
                            {inactive && <span className="shrink-0 rounded-full border border-pos-edge px-2 py-0.5 text-[11px]">Inactivo</span>}
                          </div>
                          <StockBar item={i} />
                          <Oversold item={i} />
                        </td>
                        <td className="px-3 py-3">{unitLabel(i.unit)}</td>
                        <td className="px-3 py-3 text-right font-semibold whitespace-nowrap text-pos-ink tabular-nums">{formatQty(i.stock_qty)}</td>
                        <td className="px-3 py-3 text-right whitespace-nowrap text-pos-slate tabular-nums">{i.min_stock_qty > 0 ? formatQty(i.min_stock_qty) : "—"}</td>
                        <td className="px-5 py-3">
                          {!inactive && (
                            <div className="flex justify-end gap-1.5">
                              <Button size="sm" variant="soft" onClick={() => setMoving({ item: i, kind: "purchase" })}>
                                <ArrowDown aria-hidden /> Entrada
                              </Button>
                              <Button size="sm" onClick={() => setMoving({ item: i, kind: "waste" })}>
                                <ArrowUp aria-hidden /> Salida
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => setMoving({ item: i, kind: "adjustment" })}>
                                <ClipboardCheck aria-hidden /> Conteo
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </Card>

        <Card className="self-start">
          <CardTitle>Últimos movimientos</CardTitle>
          {movements.length === 0 ? (
            <Empty>{loading ? "Cargando…" : "Sin movimientos todavía."}</Empty>
          ) : (
            <ul className="max-h-[560px] divide-y divide-pos-line overflow-y-auto">
              {movements.map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{m.item_name}</p>
                    <p className="truncate text-xs text-pos-slate">
                      {MOVEMENT_LABEL[m.movement_type]} · {formatDateTime(m.created_at)}
                    </p>
                    {m.notes && <p className="truncate text-xs text-pos-slate">{m.notes}</p>}
                  </div>
                  <span className={cx("shrink-0 text-sm font-semibold whitespace-nowrap tabular-nums", m.qty_delta < 0 ? "text-pos-slate" : "text-pos-ink")}>
                    {m.qty_delta > 0 ? "+" : "−"}
                    {qtyWithUnit(Math.abs(m.qty_delta), m.unit)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <MovementDialog
        target={moving}
        onClose={() => setMoving(null)}
        onDone={async (message) => {
          setMoving(null);
          toast.show(message);
          await load();
        }}
        onStale={load}
      />
      <InventoryScanReview
        result={scanned}
        items={items}
        onClose={() => setScanned(null)}
        onImported={async (message) => {
          setScanned(null);
          toast.show(message);
          await load();
        }}
      />
      <NewItemDialog
        open={creating}
        onClose={() => setCreating(false)}
        onDone={async (name) => {
          setCreating(false);
          toast.show(`Insumo ${name} creado`);
          await load();
        }}
      />
      {toast.node}
    </div>
  );
}

function MovementDialog({
  target,
  onClose,
  onDone,
  onStale,
}: {
  target: { item: InventoryItem; kind: Kind } | null;
  onClose: () => void;
  onDone: (message: string) => Promise<void>;
  onStale: () => Promise<void>;
}) {
  const [kind, setKind] = useState<Kind>("purchase");
  const [qty, setQty] = useState("");
  const [cost, setCost] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (target) {
      setKind(target.kind);
      setQty("");
      setCost("");
      setNotes("");
      setError(null);
    }
  }, [target]);

  if (!target) return <Modal open={false} title="" onClose={onClose}>{null}</Modal>;
  const { item } = target;
  const parsed = parseQty(qty);
  const next =
    parsed === null ? null : kind === "purchase" ? item.stock_qty + parsed : kind === "waste" ? item.stock_qty - parsed : parsed;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!qty.trim()) return setError(kind === "adjustment" ? "Escribe la cantidad que contaste." : "Escribe la cantidad.");
    if (parsed === null) return setError("La cantidad debe ser un número igual o mayor que cero, con máximo 2 decimales.");
    if (kind !== "adjustment" && parsed === 0) return setError("La cantidad debe ser mayor que cero.");
    if (kind === "waste" && parsed > item.stock_qty) {
      return setError(`No hay suficiente: quedan ${qtyWithUnit(Math.max(item.stock_qty, 0), item.unit)}.`);
    }
    let unitCost: number | null = null;
    if (kind === "purchase" && cost.trim()) {
      unitCost = parseRdToCents(cost);
      if (unitCost === null) return setError("El costo por unidad no es un monto válido.");
    }
    setBusy(true);
    try {
      const res = await api<{ changed: boolean; stock_qty: number }>(`/api/inventory/${item.id}/movements`, {
        body: { type: kind, qty: qty.trim().replace(",", "."), unit_cost_cents: unitCost, notes: notes.trim() || null },
      });
      await onDone(
        res.changed
          ? `${item.name}: ${qtyWithUnit(res.stock_qty, item.unit)} disponibles`
          : `${item.name}: el conteo coincide, no hubo cambios`,
      );
    } catch (err) {
      setError((err as Error).message);
      if ((err as { status?: number }).status === 409) await onStale();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title={item.name} onClose={onClose}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <Segmented<Kind> label="Tipo de movimiento" value={kind} onChange={setKind} options={KIND_OPTIONS} />
        <Field label={kind === "adjustment" ? `Cantidad contada (${unitLabel(item.unit)})` : `Cantidad (${unitLabel(item.unit)})`}>
          {(id) => <Input id={id} inputMode="decimal" autoComplete="off" placeholder="0" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus className="tabular-nums" />}
        </Field>
        {kind === "purchase" && (
          <Field label="Costo por unidad (opcional)" hint="Se usa para el costo de tus recetas. No crea un gasto: si pagaste, regístralo en Gastos.">
            {(id) => <MoneyInput id={id} value={cost} onChange={(e) => setCost(e.target.value)} />}
          </Field>
        )}
        <Field label="Nota (opcional)">
          {(id) => <Input id={id} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={255} placeholder={kind === "waste" ? "Ej.: se usó en producción, se dañó" : ""} />}
        </Field>
        <div className="flex items-center justify-between rounded-2xl bg-pos-soft px-4 py-3 text-sm">
          <span className="text-pos-slate">Existencia</span>
          <span className="font-semibold tabular-nums">
            {qtyWithUnit(item.stock_qty, item.unit)}
            {next !== null && next !== item.stock_qty && (
              <>
                {" "}
                → <span className={next < 0 ? "underline decoration-2" : ""}>{next < 0 ? "−" : ""}{qtyWithUnit(Math.abs(next), item.unit)}</span>
              </>
            )}
          </span>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Guardando…" : `Registrar ${KIND_OPTIONS.find((k) => k.value === kind)!.label.toLowerCase()}`}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function NewItemDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (name: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("lb");
  const [min, setMin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setName("");
      setUnit("lb");
      setMin("");
      setError(null);
    }
  }, [open]);

  return (
    <Modal open={open} title="Nuevo insumo" onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (!name.trim()) return setError("Escribe el nombre del insumo.");
          const minQty = min.trim() ? parseQty(min) : 0;
          if (minQty === null) return setError("El mínimo debe ser un número igual o mayor que cero, con máximo 2 decimales.");
          setBusy(true);
          try {
            await api("/api/inventory", { body: { name: name.trim(), unit, min_stock_qty: min.trim().replace(",", ".") || "0" } });
            await onDone(name.trim());
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Nombre">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Ej.: Harina de trigo" autoFocus />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Unidad">
            {(id) => (
              <Select id={id} value={unit} onChange={(e) => setUnit(e.target.value)}>
                {UNITS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Mínimo">{(id) => <Input id={id} inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} placeholder="0" className="tabular-nums" />}</Field>
        </div>
        <p className="text-xs text-pos-slate">Empieza en 0. Luego registra una entrada o un conteo físico.</p>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Guardando…" : "Crear insumo"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
