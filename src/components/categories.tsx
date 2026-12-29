"use client";

import { Pencil, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { Category, CategoryKind } from "@/lib/types";
import { useBusiness } from "./business-context";
import { Alert, Badge, Button, Card, CardTitle, cx, Empty, Field, Input, Modal, useToast } from "./ui";
import { useApi } from "./use-api";

const KIND_TEXT: Record<CategoryKind, { title: string; usage: (n: number) => string }> = {
  product: { title: "Categorías de productos", usage: (n) => `${n} ${n === 1 ? "producto" : "productos"}` },
  expense: { title: "Categorías de gastos", usage: (n) => `${n} ${n === 1 ? "gasto" : "gastos"}` },
};

const NO_CATEGORIES: Category[] = [];

export function useCategories(kind: CategoryKind, { onlyActive = false } = {}) {
  const { data, error, reload } = useApi<{ categories: Category[] }>(`/api/categories/${kind}${onlyActive ? "?active=1" : ""}`);
  return { categories: data?.categories ?? NO_CATEGORIES, error, reload };
}

/** Crear o renombrar una categoría. */
export function CategoryDialog({
  kind,
  open,
  editing,
  onClose,
  onSaved,
}: {
  kind: CategoryKind;
  open: boolean;
  editing?: Category | null;
  onClose: () => void;
  onSaved: (category: Category) => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setName(editing?.name ?? "");
      setError(null);
    }
  }, [open, editing]);
  const what = kind === "product" ? "de productos" : "de gastos";
  return (
    <Modal open={open} title={editing ? `Renombrar categoría ${what}` : `Nueva categoría ${what}`} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return setError("Escribe el nombre.");
          setBusy(true);
          setError(null);
          try {
            if (editing) {
              await api(`/api/categories/${kind}/${encodeURIComponent(editing.id)}`, { method: "PATCH", body: { name: name.trim() } });
              onSaved({ ...editing, name: name.trim() });
            } else {
              const d = await api<{ category: Category }>(`/api/categories/${kind}`, { body: { name: name.trim() } });
              onSaved(d.category);
            }
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Nombre">
          {(id) => (
            <Input
              id={id}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              autoFocus
              placeholder={kind === "product" ? "Ej.: Bebidas" : "Ej.: Limpieza"}
            />
          )}
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? "Guardando…" : editing ? "Guardar" : "Crear categoría"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Tarjeta para administrar categorías en Ajustes. */
export function CategoryManager({ kind, onChanged, version = 0 }: { kind: CategoryKind; onChanged?: () => void; version?: number }) {
  const { categories, error, reload } = useCategories(kind);
  const { productCosts } = useBusiness();
  useEffect(() => {
    if (version > 0) reload();
  }, [version, reload]);
  const toast = useToast();
  const [dialog, setDialog] = useState<{ open: boolean; editing: Category | null }>({ open: false, editing: null });

  async function toggle(c: Category) {
    try {
      await api(`/api/categories/${kind}/${encodeURIComponent(c.id)}`, { method: "PATCH", body: { is_active: !c.is_active } });
      toast.show(c.is_active ? `${c.name} desactivada` : `${c.name} activada`);
      await reload();
      onChanged?.();
    } catch (e) {
      toast.show((e as Error).message);
    }
  }

  async function toggleSupply(c: Category) {
    try {
      await api(`/api/categories/${kind}/${encodeURIComponent(c.id)}`, { method: "PATCH", body: { is_supply: !c.is_supply } });
      toast.show(c.is_supply ? `${c.name} se resta de las utilidades` : `${c.name} cuenta como compra de insumos`);
      await reload();
    } catch (e) {
      toast.show((e as Error).message);
    }
  }

  return (
    <Card className="min-w-0">
      <CardTitle
        action={
          <Button size="sm" variant="primary" onClick={() => setDialog({ open: true, editing: null })}>
            <Plus aria-hidden /> Nueva categoría
          </Button>
        }
      >
        {KIND_TEXT[kind].title}
      </CardTitle>
      {error && (
        <div className="p-4">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {categories.length === 0 && !error ? (
        <Empty>Todavía no hay categorías.</Empty>
      ) : (
        <ul className="divide-y divide-pos-line">
          {categories.map((c) => (
            <li key={c.id} className={cx("flex flex-wrap items-center gap-2 px-5 py-2.5", !c.is_active && "text-pos-slate")}>
              <div className="min-w-32 flex-1">
                <p className="text-sm font-medium break-words">{c.name}</p>
                <p className="text-xs text-pos-slate">{KIND_TEXT[kind].usage(c.usage_count)}</p>
                {productCosts && c.is_supply !== undefined && (
                  <label className="mt-1 flex w-fit items-center gap-2 py-1 text-xs text-pos-slate">
                    <input type="checkbox" checked={c.is_supply} onChange={() => toggleSupply(c)} className="accent-pos-brand" />
                    Compra de insumos
                  </label>
                )}
              </div>
              {!c.is_active && <Badge>Inactiva</Badge>}
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setDialog({ open: true, editing: c })}>
                  <Pencil aria-hidden /> Renombrar
                </Button>
                <Button size="sm" variant="outline" onClick={() => toggle(c)}>
                  {c.is_active ? "Desactivar" : "Activar"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="border-t border-pos-line px-5 py-3 text-xs text-pos-slate">
        {kind === "product"
          ? "Al desactivar una categoría, sus productos dejan de salir en Ventas."
          : `Al desactivar una categoría, ya no se puede elegir en Gastos. Los gastos guardados no cambian.${productCosts ? " Lo marcado como compra de insumos no se resta de Utilidades, porque ya cuenta en el costo de cada producto." : ""}`}
      </p>
      <CategoryDialog
        kind={kind}
        open={dialog.open}
        editing={dialog.editing}
        onClose={() => setDialog({ open: false, editing: null })}
        onSaved={async (c) => {
          setDialog({ open: false, editing: null });
          toast.show(dialog.editing ? "Categoría renombrada" : `Categoría ${c.name} creada`);
          await reload();
          onChanged?.();
        }}
      />
      {toast.node}
    </Card>
  );
}
