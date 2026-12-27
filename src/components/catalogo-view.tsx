"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { centsToPlain, formatRD, getCurrencySymbol, parseRdToCents } from "@/lib/money";
import type { Indicator } from "@/lib/fiscal/tax";
import type { ScanResult } from "@/lib/scan-types";
import type { CatalogItem } from "@/lib/types";
import { useBusiness } from "./business-context";
import { CategoryManager } from "./categories";
import { ScanButton, useScanEnabled } from "./document-scan";
import { useSaleFiscal } from "./fiscal-sale";
import { ITBIS_LABEL, ItbisSelect } from "./impuestos/shared";
import { CatalogScanReview } from "./scan-review";
import { Alert, Badge, Button, Card, CardTitle, cx, EmptyState, Field, Input, Modal, MoneyInput, useToast } from "./ui";

type Draft = { id: string | null; name: string; category: string; sku: string; price: string; is_active: boolean; billing_indicator: Indicator };

const EMPTY_DRAFT: Draft = { id: null, name: "", category: "", sku: "", price: "", is_active: true, billing_indicator: 1 };

/** CATÁLOGO: productos del negocio (crear, editar, activar/desactivar y borrar los que nunca se vendieron). */
export function CatalogoView() {
  const { canManage } = useBusiness();
  const toast = useToast();
  const { info: fiscal } = useSaleFiscal();
  const [items, setItems] = useState<CatalogItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [version, setVersion] = useState(0);
  const [scanned, setScanned] = useState<Extract<ScanResult, { target: "catalog" }> | null>(null);
  const scanEnabled = useScanEnabled();
  const onScan = (r: ScanResult) => {
    if (r.target === "catalog") setScanned(r);
  };

  const load = useCallback(async () => {
    try {
      const d = await api<{ items: CatalogItem[] }>("/api/catalog");
      setItems(d.items);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      setItems((prev) => prev ?? []);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const categories: string[] = Array.from(new Set<string>((items ?? []).map((i) => i.category_name))).sort((a, b) => a.localeCompare(b));
  const visible = (items ?? []).filter((i) => showInactive || i.is_active);

  async function toggle(item: CatalogItem) {
    try {
      await api(`/api/catalog/${encodeURIComponent(item.id)}`, { method: "PATCH", body: { is_active: !item.is_active } });
      toast.show(item.is_active ? `${item.name} desactivado` : `${item.name} activado`);
      await load();
    } catch (e) {
      toast.show((e as Error).message);
    }
  }

  async function remove(item: CatalogItem) {
    if (!window.confirm(`¿Borrar "${item.name}"? Solo se puede si nunca se vendió ni se pidió.`)) return;
    try {
      await api(`/api/catalog/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      toast.show(`${item.name} borrado`);
      await load();
      setVersion((v) => v + 1);
    } catch (e) {
      toast.show((e as Error).message);
    }
  }

  const newProduct = () => setDraft({ ...EMPTY_DRAFT });

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Card className="min-w-0">
        <CardTitle
          action={
            canManage && (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <label className="flex items-center gap-2 text-[0.8125rem] text-pos-slate">
                  <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="accent-pos-brand" />
                  Ver inactivos
                </label>
                <ScanButton target="catalog" onResult={onScan} label="Importar documento" />
                <Button size="sm" variant="primary" onClick={newProduct}>
                  <Plus aria-hidden /> Nuevo producto
                </Button>
              </div>
            )
          }
        >
          Productos
        </CardTitle>
        {error && (
          <div className="p-4">
            <Alert tone="error">{error}</Alert>
          </div>
        )}
        {items === null ? (
          <p className="p-8 text-center text-sm text-pos-slate">Cargando…</p>
        ) : items.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="Aún no tienes productos en tu catálogo"
              text={
                scanEnabled
                  ? "Sube una foto o un PDF de tu menú, lista de precios o factura y Ordina crea los productos por ti. También puedes crearlos uno a uno."
                  : "Crea tu primer producto para empezar a vender."
              }
              action={
                canManage ? (
                  <div className="flex flex-wrap justify-center gap-2">
                    <ScanButton target="catalog" onResult={onScan} label="Importar desde foto o PDF" size="md" variant="primary" />
                    <Button variant={scanEnabled ? "outline" : "primary"} onClick={newProduct}>
                      <Plus aria-hidden /> {scanEnabled ? "Crear a mano" : "Crear mi primer producto"}
                    </Button>
                  </div>
                ) : (
                  <p className="text-xs text-pos-slate">Pídele al dueño o a un administrador que cree los productos.</p>
                )
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs text-pos-slate">
                  <th className="px-5 py-2.5 font-medium">Producto</th>
                  <th className="px-3 py-2.5 font-medium">Categoría</th>
                  <th className="px-3 py-2.5 text-right font-medium">Precio ({getCurrencySymbol()})</th>
                  <th className="px-3 py-2.5 font-medium">Estado</th>
                  {canManage && <th className="px-5 py-2.5" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-pos-line">
                {visible.map((item) => (
                  <tr key={item.id} className={cx(!item.is_active && "text-pos-slate")}>
                    <td className="px-5 py-3">
                      <span className="font-semibold">{item.name}</span>
                      {item.sku && <span className="ml-2 font-mono text-xs text-pos-slate">{item.sku}</span>}
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone="brand">{item.category_name}</Badge>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tabular-nums">
                      {formatRD(item.price_cents)}
                      {fiscal && <span className="block text-xs font-normal text-pos-slate">{ITBIS_LABEL[item.billing_indicator ?? 1]}</span>}
                    </td>
                    <td className="px-3 py-3">{item.is_active ? <Badge tone="ok">Activo</Badge> : <Badge>Inactivo</Badge>}</td>
                    {canManage && (
                      <td className="px-5 py-3">
                        <div className="flex justify-end gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setDraft({
                                id: item.id,
                                name: item.name,
                                category: item.category_name,
                                sku: item.sku ?? "",
                                price: centsToPlain(item.price_cents),
                                is_active: item.is_active,
                                billing_indicator: item.billing_indicator ?? 1,
                              })
                            }
                          >
                            <Pencil aria-hidden /> Editar
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => toggle(item)}>
                            {item.is_active ? "Desactivar" : "Activar"}
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => remove(item)}>
                            <Trash2 aria-hidden /> Borrar
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <ProductDialog
          draft={draft}
          withItbis={!!fiscal}
          categories={categories}
          onClose={() => setDraft(null)}
          onSaved={async (msg) => {
            setDraft(null);
            toast.show(msg);
            await load();
            setVersion((v) => v + 1);
          }}
        />
        <CatalogScanReview
          result={scanned}
          catalog={items ?? []}
          onClose={() => setScanned(null)}
          onImported={async (msg) => {
            setScanned(null);
            toast.show(msg);
            await load();
            setVersion((v) => v + 1);
          }}
        />
        {toast.node}
      </Card>
      {canManage && items !== null && items.length > 0 && <CategoryManager kind="product" version={version} onChanged={load} />}
    </div>
  );
}

function ProductDialog({
  draft,
  categories,
  withItbis,
  onClose,
  onSaved,
}: {
  draft: Draft | null;
  categories: string[];
  withItbis: boolean;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const [form, setForm] = useState<Draft | null>(draft);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setForm(draft);
    setError(null);
  }, [draft]);

  return (
    <Modal open={!!draft} title={draft?.id ? "Editar producto" : "Nuevo producto"} onClose={onClose}>
      {form && (
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            const cents = parseRdToCents(form.price);
            if (!form.name.trim()) return setError("Escribe el nombre.");
            if (!form.category.trim()) return setError("Escribe una categoría (por ejemplo, Bebidas).");
            if (cents === null) return setError("Escribe un precio válido (máximo 2 decimales).");
            setBusy(true);
            try {
              const body = {
                name: form.name.trim(),
                category: form.category.trim(),
                sku: form.sku.trim() || null,
                price_cents: cents,
                is_active: form.is_active,
                ...(withItbis ? { billing_indicator: form.billing_indicator } : {}),
              };
              if (form.id) await api(`/api/catalog/${encodeURIComponent(form.id)}`, { method: "PATCH", body });
              else await api("/api/catalog", { body });
              await onSaved(form.id ? "Producto actualizado" : "Producto creado");
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Nombre">{(id) => <Input id={id} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={150} autoFocus />}</Field>
          <Field label="Categoría" hint="Escribe una nueva o elige una que ya uses.">
            {(id) => (
              <>
                <Input id={id} list="categorias-productos" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} maxLength={80} />
                <datalist id="categorias-productos">
                  {categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <Field label="Precio">{(id) => <MoneyInput id={id} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />}</Field>
          {withItbis && <Field label="ITBIS incluido en el precio">{(id) => <ItbisSelect id={id} value={form.billing_indicator} onChange={(billing_indicator) => setForm({ ...form, billing_indicator })} />}</Field>}
          <Field label="SKU (opcional)">{(id) => <Input id={id} value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} maxLength={60} />}</Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="accent-pos-brand" />
            Disponible (aparece en VENTA)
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
      )}
    </Modal>
  );
}
