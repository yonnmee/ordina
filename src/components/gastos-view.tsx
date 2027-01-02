"use client";

import { ArrowLeftRight, Ban, Check, Receipt, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { PAYMENT_SOURCE_LABEL, type PaymentSource } from "@/lib/labels";
import { centsToPlain, formatRD, getCurrencySymbol, parseRdToCents } from "@/lib/money";
import { formatTime } from "@/lib/time";
import type { ScanResult } from "@/lib/scan-types";
import type { Expense } from "@/lib/types";
import { CategoryDialog, useCategories } from "./categories";
import { useBusiness } from "./business-context";
import { ScanButton, ScanWarnings, useScanEnabled } from "./document-scan";
import { useShift } from "./shift-context";
import { Alert, Badge, Button, Card, CardTitle, cx, Empty, Field, Input, Kpi, MoneyInput, QtyInput, Segmented, Select, useToast, VoidDialog, Amount, SearchInput } from "./ui";
import { useApi } from "./use-api";

type SourceFilter = "all" | PaymentSource;

const NO_EXPENSES: Expense[] = [];

export function GastosView() {
  const { shift, refresh: refreshShift } = useShift();
  const toast = useToast();
  const { data, reload: load } = useApi<{ expenses: Expense[] }>(shift && `/api/expenses?shift_id=${shift.id}`);
  const expenses = data?.expenses ?? NO_EXPENSES;
  const [search, setSearch] = useState("");
  const [source, setSource] = useState<SourceFilter>("all");
  const [voiding, setVoiding] = useState<Expense | null>(null);
  const { canManage } = useBusiness();

  const [description, setDescription] = useState("");
  const { categories, error: categoriesError, reload: reloadCategories } = useCategories("expense", { onlyActive: true });
  const [category, setCategory] = useState("");
  const [newCategoryOpen, setNewCategoryOpen] = useState(false);
  useEffect(() => {
    if (categories.length > 0 && !categories.some((c) => c.id === category)) setCategory(categories[0].id);
  }, [categories, category]);
  const [paymentSource, setPaymentSource] = useState<PaymentSource>("cash_drawer");
  const [amount, setAmount] = useState("");
  const [qty, setQty] = useState(1);
  const unitCents = parseRdToCents(amount);
  const totalCents = unitCents !== null ? unitCents * qty : null;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanned, setScanned] = useState<Extract<ScanResult, { target: "expense" }> | null>(null);
  const scanEnabled = useScanEnabled();

  /** Llena el formulario con lo leído de la factura; la persona revisa, elige el origen y guarda. */
  function applyScan(r: ScanResult) {
    if (r.target !== "expense") return;
    setScanned(r);
    setError(null);
    const ref = r.invoice_number ? ` · Fact. ${r.invoice_number}` : "";
    setDescription(`${r.description.slice(0, 255 - ref.length)}${ref}`);
    setAmount(r.total_cents !== null ? centsToPlain(r.total_cents) : "");
    setQty(1);
    if (r.category_id && categories.some((c) => c.id === r.category_id)) setCategory(r.category_id);
    toast.show(r.total_cents !== null ? "Factura leída: revisa los datos y guarda" : "Factura leída: escribe el monto, no se leyó con claridad");
  }

  const active = expenses.filter((e) => e.status === "active");
  const sum = (list: Expense[]) => list.reduce((s, e) => s + e.amount_cents, 0);
  const kpiTotal = sum(active);
  const kpiCash = sum(active.filter((e) => e.payment_source === "cash_drawer"));
  const kpiTransfer = sum(active.filter((e) => e.payment_source === "transfer"));

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter(
      (e) =>
        (source === "all" || e.payment_source === source) &&
        (!q || e.description.toLowerCase().includes(q) || e.category_name.toLowerCase().includes(q)),
    );
  }, [expenses, search, source]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const unit = parseRdToCents(amount);
    if (!description.trim()) return setError("Escribe la descripción.");
    if (!category) return setError("Elige una categoría.");
    if (unit === null || unit <= 0) return setError("Escribe un monto válido (mayor que cero, máximo 2 decimales).");
    const cents = unit * qty;
    if (cents > 2_000_000_000) return setError("El monto es demasiado alto.");
    // Con más de una unidad, la descripción guarda el detalle: "Harina 25 lb (×3 a RD$ 1,200.00)".
    const suffix = qty > 1 ? ` (×${qty} a ${formatRD(unit)})` : "";
    const fullDescription = `${description.trim().slice(0, 255 - suffix.length)}${suffix}`;
    setSaving(true);
    try {
      await api("/api/expenses", {
        body: { description: fullDescription, category, payment_source: paymentSource, amount_cents: cents },
      });
      toast.show(`Gasto guardado · ${formatRD(cents)}`);
      setDescription("");
      setAmount("");
      setQty(1);
      setScanned(null);
      // El gasto ya quedó guardado: la lista y los totales se actualizan por detrás.
      void load();
      void refreshShift();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {!shift && (
        <Alert>
          No hay turno abierto. <Link href="/flujo-de-caja" className="font-semibold text-pos-link underline underline-offset-2">Abre un turno</Link> para registrar gastos.
        </Alert>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_21.25rem] xl:grid-cols-[minmax(0,1fr)_23.75rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchInput label="Buscar gastos" value={search} onChange={(e) => setSearch(e.target.value)} />
            <div className="sm:w-80">
              <Segmented<SourceFilter>
                label="Filtrar por origen"
                value={source}
                onChange={setSource}
                options={[
                  { value: "all", label: "Todos" },
                  { value: "cash_drawer", label: "Caja" },
                  { value: "transfer", label: "Transferencia" },
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            <Kpi tone="expense" icon={Receipt} label="Total gastos del turno" value={formatRD(kpiTotal)} sub={`${active.length} ${active.length === 1 ? "gasto activo" : "gastos activos"}`} />
            <Kpi icon={Wallet} label="Desde caja" value={formatRD(kpiCash)} />
            <Kpi icon={ArrowLeftRight} label="Por transferencia" value={formatRD(kpiTransfer)} />
          </div>

          <Card className="min-w-0">
            <CardTitle>Gastos del turno</CardTitle>
            {visible.length === 0 ? (
              <Empty>{shift ? (expenses.length ? "Ningún gasto coincide con el filtro." : "Todavía no hay gastos en este turno.") : "Sin turno abierto."}</Empty>
            ) : (
              <>
              <ul className="divide-y divide-pos-line md:hidden lg:block xl:hidden">
                {visible.map((e) => {
                  const voided = e.status === "voided";
                  return (
                    <li key={e.id} className={cx("flex items-start gap-3 px-5 py-3.5 text-sm", voided && "text-pos-slate")}>
                      <div className="min-w-0 flex-1">
                        <p className="leading-snug font-medium break-words">{e.description}</p>
                        <p className="mt-0.5 text-[13px] text-pos-slate">
                          {formatTime(e.created_at)} · {e.category_name} · {PAYMENT_SOURCE_LABEL[e.payment_source]}
                        </p>
                        {voided && <p className="text-[13px] break-words">Motivo: {e.void_reason}</p>}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <p className={cx("font-semibold whitespace-nowrap tabular-nums", voided ? "line-through" : "text-pos-ink")}>{formatRD(e.amount_cents)}</p>
                        {voided ? (
                          <Badge tone="danger">Anulado</Badge>
                        ) : (
                          canManage && (
                            <Button size="sm" variant="ghost" className="-mr-3" onClick={() => setVoiding(e)}>
                              <Ban aria-hidden /> Anular
                            </Button>
                          )
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="hidden overflow-x-auto md:block lg:hidden xl:block">
                <table className="w-full min-w-[600px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-pos-slate">
                      <th className="px-5 py-2.5 font-medium">Hora</th>
                      <th className="px-3 py-2.5 font-medium">Descripción</th>
                      <th className="px-3 py-2.5 font-medium">Categoría</th>
                      <th className="px-3 py-2.5 font-medium">Origen</th>
                      <th className="px-3 py-2.5 text-right font-medium">Monto ({getCurrencySymbol()})</th>
                      <th className="px-5 py-2.5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-pos-line">
                    {visible.map((e) => (
                      <tr key={e.id} className={e.status === "voided" ? "text-pos-slate" : ""}>
                        <td className="px-5 py-3 whitespace-nowrap">{formatTime(e.created_at)}</td>
                        <td className="max-w-[240px] px-3 py-3">
                          <p className="truncate">{e.description}</p>
                          {e.status === "voided" && <p className="truncate text-xs">Motivo: {e.void_reason}</p>}
                        </td>
                        <td className="px-3 py-3">
                          <Badge tone="brand">{e.category_name}</Badge>
                        </td>
                        <td className="px-3 py-3">{PAYMENT_SOURCE_LABEL[e.payment_source]}</td>
                        <td className={cx("px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums", e.status === "voided" ? "line-through" : "text-pos-ink")}>
                          {formatRD(e.amount_cents)}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {e.status === "active" ? (
                            canManage && (
                              <Button size="sm" variant="ghost" onClick={() => setVoiding(e)}>
                                <Ban aria-hidden /> Anular
                              </Button>
                            )
                          ) : (
                            <Badge tone="danger">Anulado</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </Card>
        </div>

        <Card className="self-start lg:sticky lg:top-24">
          <CardTitle action={<ScanButton target="expense" onResult={applyScan} />}>Registrar gasto</CardTitle>
          <form className="flex flex-col gap-4 p-5" onSubmit={save}>
            {scanned ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-start justify-between gap-3 rounded-2xl bg-pos-brand-soft px-4 py-3 text-[13px] text-pos-brand-ink">
                  <p>
                    <span className="font-semibold">Leído de la factura</span>
                    {[scanned.supplier, scanned.date].filter(Boolean).length > 0 && <> · {[scanned.supplier, scanned.date].filter(Boolean).join(" · ")}</>}
                    . Revisa los datos y elige el origen del fondo.
                  </p>
                  <button type="button" onClick={() => setScanned(null)} className="shrink-0 font-semibold underline-offset-2 hover:underline">
                    Ocultar
                  </button>
                </div>
                <ScanWarnings warnings={scanned.warnings} />
              </div>
            ) : (
              scanEnabled && <p className="text-[13px] text-pos-slate">¿Tienes la factura? Usa <span className="font-semibold">Escanear factura</span> y Ordina llena el formulario.</p>
            )}
            <Field label="Descripción">
              {(id) => <Input id={id} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={255} placeholder="Ej.: Harina 25 lb" />}
            </Field>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="gasto-categoria" className="text-[0.8125rem] font-medium text-pos-slate">
                  Categoría
                </label>
                <button
                  type="button"
                  onClick={() => setNewCategoryOpen(true)}
                  className="text-[0.8125rem] font-semibold text-pos-link underline-offset-2 hover:underline"
                >
                  + Nueva categoría
                </button>
              </div>
              <Select id="gasto-categoria" value={category} onChange={(e) => setCategory(e.target.value)}>
                {categories.length === 0 && <option value="">Sin categorías</option>}
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
              {categoriesError && <p className="text-xs text-pos-ink">{categoriesError}</p>}
            </div>
            <Field label="Origen del fondo">
              {() => (
                <Segmented<PaymentSource>
                  label="Origen del fondo"
                  value={paymentSource}
                  onChange={setPaymentSource}
                  options={[
                    { value: "cash_drawer", label: "Caja" },
                    { value: "transfer", label: "Transferencia" },
                  ]}
                />
              )}
            </Field>
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-[0.8125rem] font-medium text-pos-slate">Cantidad</span>
                <QtyInput min={1} value={qty} onChange={setQty} label="unidades del gasto" />
              </div>
              <Field label={qty > 1 ? "Monto por unidad" : `Monto (${getCurrencySymbol()})`}>{(id) => <MoneyInput id={id} value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
            </div>
            {qty > 1 && (
              <div className="flex items-center justify-between rounded-2xl bg-pos-soft px-4 py-3">
                <span className="text-sm text-pos-slate">Total del gasto</span>
                <span className="text-xl font-bold">
                  <Amount value={totalCents !== null ? formatRD(totalCents) : "—"} />
                </span>
              </div>
            )}
            {error && <Alert tone="error">{error}</Alert>}
            <Button type="submit" variant="primary" size="lg" disabled={!shift || saving} className="w-full">
              <Check aria-hidden /> {saving ? "Guardando…" : "Guardar gasto"}
            </Button>
          </form>
        </Card>
      </div>

      <VoidDialog
        open={!!voiding}
        what={voiding ? `gasto de ${formatRD(voiding.amount_cents)}` : "gasto"}
        onClose={() => setVoiding(null)}
        onConfirm={async (reason) => {
          await api(`/api/expenses/${voiding!.id}/void`, { body: { void_reason: reason } });
          toast.show("Gasto anulado");
          await Promise.all([load(), refreshShift()]);
        }}
      />
      <CategoryDialog
        kind="expense"
        open={newCategoryOpen}
        onClose={() => setNewCategoryOpen(false)}
        onSaved={async (c) => {
          setNewCategoryOpen(false);
          await reloadCategories();
          setCategory(c.id);
          toast.show(`Categoría ${c.name} creada`);
        }}
      />
      {toast.node}
    </div>
  );
}
