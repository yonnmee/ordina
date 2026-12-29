"use client";

import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { recipeUnitCost } from "@/lib/costs";
import { unitLabel } from "@/lib/labels";
import { centsToPlain, formatRD, parseRdToCents } from "@/lib/money";
import { formatQty, parseQty } from "@/lib/quantity";
import type { InventoryItem, ProductCosts } from "@/lib/types";
import { Alert, Button, cx, Field, Input, MoneyInput, Select } from "./ui";
import { useApi } from "./use-api";

type Line = { key: string; itemId: string; qty: string; cost: string };
export type CostDraft = { cost: string; yield: string; lines: Line[] };

const newLine = (): Line => ({ key: crypto.randomUUID(), itemId: "", qty: "", cost: "" });

export function toCostDraft(costs?: ProductCosts): CostDraft {
  return {
    cost: costs && costs.manual_cost_cents !== null ? centsToPlain(costs.manual_cost_cents) : "",
    yield: String(costs?.recipe_yield ?? 1),
    lines: (costs?.recipe ?? []).map((l) => ({
      key: l.inventory_item_id,
      itemId: l.inventory_item_id,
      qty: formatQty(l.qty).replace(/,/g, ""),
      cost: l.unit_cost_cents === null ? "" : centsToPlain(l.unit_cost_cents),
    })),
  };
}

const parseYield = (text: string) => (/^[1-9]\d{0,3}$/.test(text.trim()) ? Number(text) : null);

/** Lo que se manda al servidor, o el primer error para mostrar. Las líneas que quedaron vacías se ignoran. Sin costos solo va la receta y los que hubiera no cambian. */
export function costBody(draft: CostDraft, withCosts: boolean): { error: string } | { body: Record<string, unknown> } {
  const cost = withCosts && draft.cost.trim() ? parseRdToCents(draft.cost) : null;
  if (withCosts && draft.cost.trim() && cost === null) return { error: "El costo por unidad no es un monto válido." };
  const lines = [];
  for (const l of draft.lines) {
    if (!l.itemId && !l.qty.trim()) continue;
    if (!l.itemId) return { error: "Elige el insumo en cada línea de la receta." };
    if (!parseQty(l.qty)) return { error: "Escribe la cantidad de cada insumo (mayor que cero, máximo 2 decimales)." };
    const unitCost = withCosts && l.cost.trim() ? parseRdToCents(l.cost) : null;
    if (withCosts && l.cost.trim() && !unitCost) return { error: "El costo de cada insumo debe ser un monto mayor que cero." };
    lines.push({ inventory_item_id: l.itemId, qty: l.qty.trim().replace(",", "."), unit_cost_cents: unitCost });
  }
  const recipeYield = parseYield(draft.yield);
  if (lines.length > 0 && recipeYield === null) return { error: "Escribe para cuántas unidades alcanza la receta (un número entero, desde 1)." };
  return { body: { ...(withCosts ? { cost_cents: cost } : {}), recipe: { yield: recipeYield ?? 1, lines } } };
}

/** Receta de un producto y, si el negocio lo lleva, su costo por unidad. */
export function RecipeEditor({ value, withCosts, priceCents, onChange }: { value: CostDraft; withCosts: boolean; priceCents: number | null; onChange: (v: CostDraft) => void }) {
  const { data, error } = useApi<{ items: InventoryItem[] }>("/api/inventory");
  const items = data?.items ?? [];
  const used = new Set(value.lines.map((l) => l.itemId));
  const setLine = (key: string, change: Partial<Line>) => onChange({ ...value, lines: value.lines.map((l) => (l.key === key ? { ...l, ...change } : l)) });

  const filled = value.lines.filter((l) => l.itemId);
  const recipeCost = recipeUnitCost(
    filled.map((l) => ({ qty: parseQty(l.qty) ?? 0, unit_cost_cents: parseRdToCents(l.cost) || null })),
    parseYield(value.yield) ?? 0,
  );
  const cost = value.cost.trim() ? parseRdToCents(value.cost) : recipeCost;
  const margin = cost !== null && priceCents !== null ? priceCents - cost : null;

  return (
    <>
      {withCosts && <Field
        label="Costo por unidad (opcional)"
        hint={
          recipeCost !== null
            ? `Según la receta: ${formatRD(recipeCost)}. Déjalo vacío para usar ese.`
            : filled.length > 0
              ? "Para calcularlo solo, escribe cuánto te cuesta cada insumo de la receta."
              : "Lo que te cuesta hacer o comprar una unidad. Con una receta se calcula solo."
        }
      >
        {(id) => <MoneyInput id={id} value={value.cost} placeholder={recipeCost !== null ? centsToPlain(recipeCost) : "0.00"} onChange={(e) => onChange({ ...value, cost: e.target.value })} />}
      </Field>}
      <fieldset className="flex min-w-0 flex-col gap-3 rounded-2xl border border-pos-edge p-4">
        <legend className="px-1 text-sm font-semibold">Receta (opcional)</legend>
        <p className="text-xs text-pos-slate">Los insumos que lleva este producto. Al venderlo se descuentan solos del inventario.</p>
        {error && <Alert tone="error">{error}</Alert>}
        {data && items.length === 0 ? (
          <p className="text-sm text-pos-slate">
            Todavía no tienes insumos.{" "}
            <Link href="/inventario?nuevo=1" className="font-semibold text-pos-link">
              Crea el primero en Inventario
            </Link>
            .
          </p>
        ) : (
          <>
            {value.lines.map((l, n) => {
              const item = items.find((i) => i.id === l.itemId);
              const unit = item ? unitLabel(item.unit) : "unidad";
              return (
                <div key={l.key} className={cx(
                    "grid items-end gap-2 border-b border-pos-line pb-3 sm:border-0 sm:pb-0",
                    withCosts ? "grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)_2.25rem] sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.3fr)_2.5rem]" : "grid-cols-[minmax(0,1fr)_2.25rem] sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_2.5rem]",
                  )}>
                  <div className={cx(withCosts ? "col-span-3" : "col-span-2", "sm:col-span-1")}>
                    <Field label={`Insumo ${n + 1}`}>
                      {(id) => (
                        <Select
                          id={id}
                          value={l.itemId}
                          onChange={(e) => {
                            const next = items.find((i) => i.id === e.target.value);
                            setLine(l.key, { itemId: e.target.value, cost: next && next.unit_cost_cents !== null ? centsToPlain(next.unit_cost_cents) : "" });
                          }}
                        >
                          <option value="">Elige…</option>
                          {items
                            .filter((i) => i.id === l.itemId || (i.status === "active" && !used.has(i.id)))
                            .map((i) => (
                              <option key={i.id} value={i.id}>
                                {i.name}
                              </option>
                            ))}
                        </Select>
                      )}
                    </Field>
                  </div>
                  <Field label={item ? `Cantidad (${unit})` : "Cantidad"}>
                    {(id) => <Input id={id} inputMode="decimal" autoComplete="off" placeholder="0" value={l.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} className="tabular-nums" />}
                  </Field>
                  {withCosts && <Field label={`Costo por ${unit}`}>{(id) => <MoneyInput id={id} value={l.cost} onChange={(e) => setLine(l.key, { cost: e.target.value })} />}</Field>}
                  <Button type="button" variant="ghost" className="px-0" aria-label={`Quitar ${item?.name ?? `insumo ${n + 1}`}`} onClick={() => onChange({ ...value, lines: value.lines.filter((x) => x.key !== l.key) })}>
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              );
            })}
            <Button type="button" size="sm" variant="soft" className="self-start" disabled={!data || value.lines.length >= items.length} onClick={() => onChange({ ...value, lines: [...value.lines, newLine()] })}>
              <Plus aria-hidden /> Agregar insumo
            </Button>
          </>
        )}
        {value.lines.length > 0 && (
          <Field label="¿Cuántas unidades salen con esas cantidades?" hint="Ej.: si 5 lb de harina dan para 40 empanadas, escribe 5 arriba y 40 aquí.">
            {(id) => <Input id={id} inputMode="numeric" autoComplete="off" value={value.yield} onChange={(e) => onChange({ ...value, yield: e.target.value })} className="tabular-nums" />}
          </Field>
        )}
      </fieldset>
      {withCosts && margin !== null && (
        <p className="flex items-center justify-between gap-3 rounded-2xl bg-pos-soft px-4 py-3 text-sm">
          <span className="text-pos-slate">{margin < 0 ? "Pierdes por unidad" : "Ganas por unidad"}</span>
          <span className="font-semibold whitespace-nowrap tabular-nums">
            {formatRD(Math.abs(margin))}
            {priceCents ? ` (${Math.round((Math.abs(margin) / priceCents) * 100)} %)` : ""}
          </span>
        </p>
      )}
    </>
  );
}
