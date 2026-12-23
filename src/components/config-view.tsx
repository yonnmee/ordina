"use client";

import { ArrowRight, Check, Pencil, Play, Plus, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client";
import { centsToPlain, formatRD, parseRdToCents } from "@/lib/money";
import { formatBusinessDate, formatDateTime } from "@/lib/time";
import type { CatalogItem, Category } from "@/lib/types";
import { AlertSettings } from "./alert-settings";
import { BankManager } from "./banks";
import { CategoryDialog, CategoryManager, useCategories } from "./categories";
import { useShift } from "./shift-context";
import { MobileHelp } from "./support";
import { Alert, Badge, Button, Card, CardTitle, cx, Empty, Field, Input, Modal, MoneyInput, Select, useToast } from "./ui";

export function ConfigView() {
  const [version, setVersion] = useState(0);
  const bump = () => setVersion((v) => v + 1);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <ShiftPanel />
        <AlertSettings />
        <BankManager />
        <CategoryManager kind="expense" />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <CatalogAdmin version={version} onCategoriesChanged={bump} />
        <CategoryManager kind="product" onChanged={bump} version={version} />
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

type Draft = { id: string | null; name: string; category: string; price: string; is_active: boolean };

function CatalogAdmin({ version, onCategoriesChanged }: { version: number; onCategoriesChanged: () => void }) {
  const toast = useToast();
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showInactive, setShowInactive] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<{ items: CatalogItem[] }>("/api/catalog");
      setItems(d.items);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const { categories, reload: reloadCategories } = useCategories("product");
  useEffect(() => {
    load();
    reloadCategories();
  }, [load, reloadCategories, version]);
  const visible = showInactive ? items : items.filter((i) => i.is_active);

  function edit(item: CatalogItem) {
    setDraft({ id: item.id, name: item.name, category: item.category, price: centsToPlain(item.price_cents), is_active: item.is_active });
  }

  async function toggle(item: CatalogItem) {
    try {
      await api(`/api/catalog/${encodeURIComponent(item.id)}`, { method: "PATCH", body: { is_active: !item.is_active } });
      toast.show(item.is_active ? `${item.name} desactivado` : `${item.name} activado`);
      await load();
    } catch (e) {
      toast.show((e as Error).message);
    }
  }

  return (
    <Card className="min-w-0">
      <CardTitle
        action={
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-pos-slate">
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="accent-pos-ink" />
              Ver inactivos
            </label>
            <Button size="sm" variant="primary" onClick={() => setDraft({ id: null, name: "", category: categories.find((c) => c.is_active)?.id ?? "", price: "", is_active: true })}>
              <Plus aria-hidden /> Nuevo producto
            </Button>
          </div>
        }
      >
        Catálogo
      </CardTitle>
      {error && (
        <div className="p-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {visible.length === 0 ? (
        <Empty>No hay productos.</Empty>
      ) : (
        <>
        <ul className="divide-y divide-pos-line pt-2 md:hidden lg:block xl:hidden">
          {visible.map((item) => (
            <li key={item.id} className={cx("flex flex-col gap-2 px-5 py-3.5 text-sm", !item.is_active && "text-pos-slate")}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium break-words">{item.name}</p>
                  <p className="text-[13px] text-pos-slate">{item.category_name}</p>
                </div>
                <p className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{formatRD(item.price_cents)}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="flex-1">{item.is_active ? <Badge>Activo</Badge> : <Badge muted>Inactivo</Badge>}</span>
                <Button size="sm" variant="ghost" onClick={() => edit(item)}>
                  <Pencil aria-hidden /> Editar
                </Button>
                <Button size="sm" variant="outline" onClick={() => toggle(item)}>
                  {item.is_active ? "Desactivar" : "Activar"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto md:block lg:hidden xl:block">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="text-left text-xs text-pos-slate">
                <th className="px-5 py-2.5 font-medium">Producto</th>
                <th className="px-3 py-2.5 font-medium">Categoría</th>
                <th className="px-3 py-2.5 text-right font-medium">Precio (RD$)</th>
                <th className="px-3 py-2.5 font-medium">Estado</th>
                <th className="px-5 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-pos-line">
              {visible.map((item) => (
                <tr key={item.id} className={cx(!item.is_active && "text-pos-slate")}>
                  <td className="px-5 py-3 font-medium">{item.name}</td>
                  <td className="px-3 py-3">{item.category_name}</td>
                  <td className="px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums">{formatRD(item.price_cents)}</td>
                  <td className="px-3 py-3">{item.is_active ? <Badge>Activo</Badge> : <Badge muted>Inactivo</Badge>}</td>
                  <td className="px-5 py-3">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" onClick={() => edit(item)}>
                        <Pencil aria-hidden /> Editar
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => toggle(item)}>
                        {item.is_active ? "Desactivar" : "Activar"}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
      <ProductDialog
        draft={draft}
        categories={categories}
        onClose={() => setDraft(null)}
        onSaved={async (msg) => {
          setDraft(null);
          toast.show(msg);
          await load();
        }}
        onCategoryCreated={() => {
          reloadCategories();
          onCategoriesChanged();
        }}
      />
      {toast.node}
    </Card>
  );
}

function ProductDialog({
  draft,
  categories,
  onClose,
  onSaved,
  onCategoryCreated,
}: {
  draft: Draft | null;
  categories: Category[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
  onCategoryCreated: () => void;
}) {
  const [newCategoryOpen, setNewCategoryOpen] = useState(false);
  const [extra, setExtra] = useState<Category[]>([]);
  const options = [...categories, ...extra.filter((e) => !categories.some((c) => c.id === e.id))].filter(
    (c) => c.is_active || c.id === draft?.category,
  );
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
            if (!form.category) return setError("Elige una categoría.");
            if (cents === null) return setError("Escribe un precio válido (máximo 2 decimales).");
            setBusy(true);
            try {
              const body = { name: form.name.trim(), category: form.category, price_cents: cents, is_active: form.is_active };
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
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="producto-categoria" className="text-xs font-medium text-pos-slate">
                Categoría
              </label>
              <button
                type="button"
                onClick={() => setNewCategoryOpen(true)}
                className="text-xs font-semibold text-pos-ink underline decoration-pos-slate/40 underline-offset-2 hover:decoration-pos-ink"
              >
                + Nueva categoría
              </button>
            </div>
            <Select id="producto-categoria" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {!form.category && <option value="">Elige una categoría</option>}
              {options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.is_active ? "" : " (inactiva)"}
                </option>
              ))}
            </Select>
          </div>
          <Field label="Precio">{(id) => <MoneyInput id={id} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />}</Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="accent-pos-ink" />
            Activo (aparece en Ventas)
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
      <CategoryDialog
        kind="product"
        open={newCategoryOpen}
        onClose={() => setNewCategoryOpen(false)}
        onSaved={(c) => {
          setNewCategoryOpen(false);
          setExtra((prev) => [...prev, c]);
          setForm((f) => (f ? { ...f, category: c.id } : f));
          onCategoryCreated();
        }}
      />
    </Modal>
  );
}
