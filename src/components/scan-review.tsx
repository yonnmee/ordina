"use client";

import { Check } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { unitLabel } from "@/lib/labels";
import { centsToPlain, formatRD, parseRdToCents } from "@/lib/money";
import { formatQty, parseQty } from "@/lib/quantity";
import type { CatalogScanItem, InventoryScanLine, ScanResult } from "@/lib/scan-types";
import { INVENTORY_UNITS } from "@/lib/scan-types";
import type { CatalogItem, InventoryItem } from "@/lib/types";
import { ScanWarnings } from "./document-scan";
import { Alert, Badge, Button, cx, Modal } from "./ui";

/** Revisión de lo que Ordina leyó, antes de guardarlo. Nada se guarda sin que la persona confirme. */

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const cell =
  "h-9 w-full min-w-0 rounded-lg border border-pos-field bg-pos-card px-2.5 text-sm text-pos-ink placeholder:text-pos-muted focus:border-pos-brand focus:ring-3 focus:ring-pos-brand/15 focus:outline-none";

// ── Catálogo ──

type CatalogRow = { include: boolean; name: string; category: string; sku: string; price: string; existing: CatalogItem | null };

export function CatalogScanReview({
  result,
  catalog,
  onClose,
  onImported,
}: {
  result: Extract<ScanResult, { target: "catalog" }> | null;
  catalog: CatalogItem[];
  onClose: () => void;
  onImported: (message: string) => Promise<void>;
}) {
  const byName = useMemo(() => new Map(catalog.map((c) => [norm(c.name), c])), [catalog]);
  const [rows, setRows] = useState<CatalogRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!result) return;
    setError(null);
    setRows(
      result.items.map((it: CatalogScanItem) => {
        const existing = byName.get(norm(it.name)) ?? null;
        return {
          include: it.price_cents !== null,
          name: it.name,
          category: existing?.category_name ?? it.category ?? "General",
          sku: it.sku ?? "",
          price: it.price_cents !== null ? centsToPlain(it.price_cents) : "",
          existing,
        };
      }),
    );
    // Solo al llegar un resultado nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  const update = (i: number, patch: Partial<CatalogRow>) => setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch } : row)));
  const selected = rows.filter((r) => r.include);
  const categories = Array.from(new Set(catalog.map((c) => c.category_name)));

  async function submit() {
    setError(null);
    const items = [];
    for (const [i, r] of rows.entries()) {
      if (!r.include) continue;
      const cents = parseRdToCents(r.price);
      if (!r.name.trim()) return setError(`Escribe el nombre en la fila ${i + 1}.`);
      if (!r.category.trim()) return setError(`Escribe la categoría en la fila ${i + 1}.`);
      if (cents === null) return setError(`Escribe un precio válido para "${r.name}".`);
      items.push({ name: r.name.trim(), category: r.category.trim(), sku: r.sku.trim() || null, price_cents: cents, existing_id: r.existing?.id ?? null });
    }
    if (items.length === 0) return setError("Marca al menos un producto.");
    setBusy(true);
    try {
      const res = await api<{ created: number; updated: number }>("/api/catalog/import", { body: { items } });
      const parts = [res.created && `${res.created} ${res.created === 1 ? "producto creado" : "productos creados"}`, res.updated && `${res.updated} ${res.updated === 1 ? "precio actualizado" : "precios actualizados"}`].filter(Boolean);
      await onImported(parts.join(" · ") || "Catálogo actualizado");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={!!result} title="Revisa los productos leídos" onClose={onClose} size="lg">
      {result && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-pos-slate">
            {result.supplier ? `${result.supplier} · ` : ""}
            {rows.length} {rows.length === 1 ? "producto encontrado" : "productos encontrados"}. Corrige lo que haga falta y desmarca lo que no quieras importar.
          </p>
          <ScanWarnings warnings={result.warnings} />
          <datalist id="scan-categorias">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <ul className="flex max-h-[50dvh] flex-col divide-y divide-pos-line overflow-y-auto rounded-2xl border border-pos-edge">
            {rows.map((r, i) => (
              <li key={i} className={cx("flex gap-3 px-3 py-3", !r.include && "opacity-55")}>
                <input type="checkbox" checked={r.include} onChange={(e) => update(i, { include: e.target.checked })} className="mt-2.5 accent-pos-brand" aria-label={`Importar ${r.name}`} />
                <div className="grid min-w-0 flex-1 grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_7rem]">
                  <input className={cx(cell, "col-span-2 sm:col-span-1")} value={r.name} maxLength={150} onChange={(e) => update(i, { name: e.target.value })} aria-label="Nombre" />
                  <input className={cell} list="scan-categorias" value={r.category} maxLength={80} onChange={(e) => update(i, { category: e.target.value })} aria-label="Categoría" placeholder="Categoría" />
                  <input className={cx(cell, "text-right tabular-nums")} inputMode="decimal" value={r.price} onChange={(e) => update(i, { price: e.target.value })} aria-label="Precio" placeholder="0.00" />
                  <div className="col-span-2 flex flex-wrap items-center gap-2 text-[12px] text-pos-slate sm:col-span-3">
                    {r.existing ? (
                      <Badge tone="brand">Ya existe · actualiza precio (antes {formatRD(r.existing.price_cents)})</Badge>
                    ) : (
                      <Badge tone="ok">Nuevo</Badge>
                    )}
                    {r.sku && <span className="font-mono">SKU {r.sku}</span>}
                    {!r.price && <span>Sin precio legible: escríbelo.</span>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {error && <Alert tone="error">{error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="button" variant="primary" disabled={busy || selected.length === 0} onClick={submit}>
              <Check aria-hidden /> {busy ? "Guardando…" : `Importar ${selected.length}`}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ── Inventario ──

type InventoryRow = { include: boolean; docName: string; itemId: string; newName: string; unit: string; qty: string; cost: string };
const NEW = "__new__";

export function InventoryScanReview({
  result,
  items,
  onClose,
  onImported,
}: {
  result: Extract<ScanResult, { target: "inventory" }> | null;
  items: InventoryItem[];
  onClose: () => void;
  onImported: (message: string) => Promise<void>;
}) {
  const active = useMemo(() => items.filter((i) => i.status === "active").sort((a, b) => a.name.localeCompare(b.name, "es")), [items]);
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!result) return;
    setError(null);
    setRows(
      result.lines.map((l: InventoryScanLine) => {
        const match = l.match_id && active.some((a) => a.id === l.match_id) ? l.match_id : null;
        return {
          include: l.qty !== null,
          docName: l.name,
          itemId: match ?? NEW,
          newName: l.name,
          unit: l.unit ?? "unit",
          qty: l.qty !== null ? String(l.qty / 100) : "",
          cost: l.unit_cost_cents !== null ? centsToPlain(l.unit_cost_cents) : "",
        };
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  const update = (i: number, patch: Partial<InventoryRow>) => setRows((r) => r.map((row, j) => (j === i ? { ...row, ...patch } : row)));
  const selected = rows.filter((r) => r.include);

  async function submit() {
    if (!result) return;
    setError(null);
    const lines = [];
    for (const r of rows) {
      if (!r.include) continue;
      const qty = parseQty(r.qty);
      if (qty === null || qty === 0) return setError(`Escribe una cantidad válida para "${r.docName}".`);
      let unitCost: number | null = null;
      if (r.cost.trim()) {
        unitCost = parseRdToCents(r.cost);
        if (unitCost === null) return setError(`El costo de "${r.docName}" no es un monto válido.`);
      }
      if (r.itemId === NEW) {
        if (!r.newName.trim()) return setError(`Escribe el nombre del insumo nuevo para "${r.docName}".`);
        lines.push({ new_item: { name: r.newName.trim(), unit: r.unit }, qty: r.qty.trim().replace(",", "."), unit_cost_cents: unitCost });
      } else lines.push({ item_id: r.itemId, qty: r.qty.trim().replace(",", "."), unit_cost_cents: unitCost });
    }
    if (lines.length === 0) return setError("Marca al menos una línea.");
    const ref = [result.supplier, result.invoice_number && `Fact. ${result.invoice_number}`].filter(Boolean).join(" · ");
    setBusy(true);
    try {
      const res = await api<{ lines: number; created: number }>("/api/inventory/import", { body: { lines, notes: ref ? `Factura: ${ref}`.slice(0, 255) : "Factura escaneada" } });
      await onImported(`${res.lines} ${res.lines === 1 ? "entrada registrada" : "entradas registradas"}${res.created ? ` · ${res.created} ${res.created === 1 ? "insumo nuevo" : "insumos nuevos"}` : ""}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={!!result} title="Revisa las entradas de la factura" onClose={onClose} size="lg">
      {result && (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-pos-slate">
            {[result.supplier, result.invoice_number && `Factura ${result.invoice_number}`, result.date].filter(Boolean).join(" · ") || "Factura leída"}. Elige a qué insumo va cada línea; las que no existan se crean.
          </p>
          <ScanWarnings warnings={result.warnings} />
          <ul className="flex max-h-[50dvh] flex-col divide-y divide-pos-line overflow-y-auto rounded-2xl border border-pos-edge">
            {rows.map((r, i) => {
              const target = active.find((a) => a.id === r.itemId);
              return (
                <li key={i} className={cx("flex gap-3 px-3 py-3", !r.include && "opacity-55")}>
                  <input type="checkbox" checked={r.include} onChange={(e) => update(i, { include: e.target.checked })} className="mt-2.5 accent-pos-brand" aria-label={`Registrar ${r.docName}`} />
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <p className="text-[13px] font-medium break-words text-pos-ink">{r.docName}</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1.5fr)_6rem_6.5rem]">
                      <select className={cx(cell, "col-span-2 sm:col-span-1")} value={r.itemId} onChange={(e) => update(i, { itemId: e.target.value })} aria-label="Insumo">
                        <option value={NEW}>+ Crear insumo nuevo</option>
                        {active.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({unitLabel(a.unit)})
                          </option>
                        ))}
                      </select>
                      <input className={cx(cell, "text-right tabular-nums")} inputMode="decimal" value={r.qty} onChange={(e) => update(i, { qty: e.target.value })} aria-label="Cantidad" placeholder="Cant." />
                      <input className={cx(cell, "text-right tabular-nums")} inputMode="decimal" value={r.cost} onChange={(e) => update(i, { cost: e.target.value })} aria-label="Costo por unidad" placeholder="Costo u." />
                    </div>
                    {r.itemId === NEW ? (
                      <div className="grid grid-cols-[minmax(0,1fr)_8.5rem] gap-2">
                        <input className={cell} value={r.newName} maxLength={120} onChange={(e) => update(i, { newName: e.target.value })} aria-label="Nombre del insumo nuevo" />
                        <select className={cell} value={r.unit} onChange={(e) => update(i, { unit: e.target.value })} aria-label="Unidad">
                          {INVENTORY_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {unitLabel(u)}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      target && (
                        <p className="text-[12px] text-pos-slate tabular-nums">
                          Existencia: {formatQty(target.stock_qty)} {unitLabel(target.unit)}
                          {parseQty(r.qty) ? ` → ${formatQty(target.stock_qty + (parseQty(r.qty) ?? 0))} ${unitLabel(target.unit)}` : ""}
                        </p>
                      )
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="text-[12px] text-pos-slate">El costo es solo de referencia: no crea un gasto. Si pagaste la factura, regístrala también en Gastos.</p>
          {error && <Alert tone="error">{error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="button" variant="primary" disabled={busy || selected.length === 0} onClick={submit}>
              <Check aria-hidden /> {busy ? "Guardando…" : `Registrar ${selected.length} ${selected.length === 1 ? "entrada" : "entradas"}`}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
