"use client";

import { Ban, Check, ChevronDown, DoorOpen, Plus, Printer, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client";
import { CHANNEL_LABEL, type Channel } from "@/lib/labels";
import { DISCOUNT_OPTIONS, discountCents, discountNeedsAuthorization, FREE_DISCOUNT_PERCENT } from "@/lib/discount";
import type { Indicator } from "@/lib/fiscal/tax";
import type { VoidCode } from "@/lib/fiscal/types";
import { centsToPlain, formatRD, getCurrencySymbol, parseRdToCents } from "@/lib/money";
import { formatTime } from "@/lib/time";
import { categorySwatches, productInitial } from "@/lib/swatch";
import type { CatalogItem, Sale } from "@/lib/types";
import { BankPicker, useBanks } from "./banks";
import { useBusiness } from "./business-context";
import { effectiveChoice, type IssuedReceipt, IssuedNotice, NO_RECEIPT, priceFor, receiptBody, ReceiptPicker, receiptProblem, useSaleFiscal } from "./fiscal-sale";
import { ItbisSelect, VoidCodeSelect } from "./impuestos/shared";
import { ReceiptButton, ReceiptNotice } from "./sale-receipt";
import { useShift } from "./shift-context";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  cx,
  Empty,
  EmptyState,
  Field,
  Input,
  inputClass,
  TotalCard,
  linkButtonClass,
  Modal,
  MoneyInput,
  QtyInput,
  Segmented,
  Select,
  Textarea,
  useToast,
  VoidDialog, Amount, SearchInput } from "./ui";
import { useApi } from "./use-api";

type Line = {
  key: string;
  catalog_item_id: string | null;
  name: string;
  /** Precio de lista, con ITBIS. */
  unit_price_cents: number;
  quantity: number;
  billing_indicator: Indicator;
};

type Method = "cash" | "card" | "transfer" | "mixed";

function paymentLabel(s: Pick<Sale, "cash_cents" | "transfer_cents" | "card_cents" | "transfer_bank" | "prepaid_cash_cents" | "prepaid_transfer_cents">, bankName: (id: string) => string): string {
  const prepaid = s.prepaid_cash_cents + s.prepaid_transfer_cents;
  if (prepaid > 0) return `Incluye abono ${formatRD(prepaid)}`;
  const bank = s.transfer_bank ? ` · ${bankName(s.transfer_bank)}` : "";
  if (s.card_cents > 0) return "Tarjeta";
  if (s.cash_cents > 0 && s.transfer_cents > 0) return `Mixto${bank}`;
  return s.transfer_cents > 0 ? `Transferencia${bank}` : "Efectivo";
}

const NO_ITEMS: CatalogItem[] = [];
const NO_SALES: Sale[] = [];

/** Pone en cada línea el nombre, el precio y el ITBIS vigentes del catálogo. Devuelve la misma lista si nada cambió. */
function syncLines(lines: Line[], catalog: CatalogItem[]): Line[] {
  let changed = false;
  const next = lines.map((l) => {
    const item = catalog.find((c) => c.id === l.catalog_item_id);
    if (!item) return l;
    const indicator = item.billing_indicator ?? 1;
    if (item.name === l.name && item.price_cents === l.unit_price_cents && indicator === l.billing_indicator) return l;
    changed = true;
    return { ...l, name: item.name, unit_price_cents: item.price_cents, billing_indicator: indicator };
  });
  return changed ? next : lines;
}

export function VentaView() {
  const { shift, totals, refresh: refreshShift } = useShift();
  const { channels, canManage } = useBusiness();
  const toast = useToast();

  const { data: catalogData, error: catalogError } = useApi<{ items: CatalogItem[] }>("/api/catalog?active=1");
  const catalog = catalogData?.items ?? NO_ITEMS;
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");

  const [lines, setLines] = useState<Line[]>([]);
  const [channel, setChannel] = useState<Channel>("counter");
  const [customer, setCustomer] = useState("");
  const [method, setMethod] = useState<Method>("cash");
  const [cashText, setCashText] = useState("");
  const [transferText, setTransferText] = useState("");
  const [note, setNote] = useState("");
  const [bank, setBank] = useState("");
  const [discountPercent, setDiscountPercent] = useState(0);
  const [adminPassword, setAdminPassword] = useState("");
  const { banks, error: banksError } = useBanks();
  const bankName = (id: string) => banks.find((b) => b.id === id)?.bank_name ?? id;
  const fiscal = useSaleFiscal();
  const [receiptChoice, setReceiptChoice] = useState(NO_RECEIPT);
  const [issued, setIssued] = useState<IssuedReceipt | null>(null);
  const [soldId, setSoldId] = useState<string | null>(null);
  const [voidCode, setVoidCode] = useState<VoidCode>("04");
  const [saving, setSaving] = useState(false);
  const [saleError, setSaleError] = useState<string | null>(null);

  const [freeOpen, setFreeOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  // Monto recién cobrado: el botón se pone verde con "Cobrado RD$ X" un momento, para confirmar sin leer el aviso.
  const [charged, setCharged] = useState<number | null>(null);
  useEffect(() => {
    if (charged === null) return;
    const t = setTimeout(() => setCharged(null), 1400);
    return () => clearTimeout(t);
  }, [charged]);
  const { data: salesData, reload: loadSales } = useApi<{ sales: Sale[] }>(shift && `/api/sales?shift_id=${shift.id}`);
  const sales = salesData?.sales ?? NO_SALES;
  const [voiding, setVoiding] = useState<Sale | null>(null);

  // El catálogo se muestra de memoria y se actualiza por detrás: si cambió un precio, la venta a medias también cambia,
  // para cobrar lo mismo que registra el servidor.
  useEffect(() => {
    setLines((prev) => syncLines(prev, catalog));
  }, [catalog]);

  const swatches = useMemo(() => categorySwatches(catalog.map((c) => c.category)), [catalog]);
  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of catalog) map.set(c.category, c.category_name);
    return [...map.entries()];
  }, [catalog]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter(
      (c) => (category === "all" || c.category === category) && (!q || c.name.toLowerCase().includes(q)),
    );
  }, [catalog, search, category]);
  const grouped = useMemo(() => {
    const map = new Map<string, CatalogItem[]>();
    for (const item of visible) map.set(item.category, [...(map.get(item.category) ?? []), item]);
    return [...map.entries()];
  }, [visible]);

  const receipt = effectiveChoice(fiscal.info, receiptChoice);
  const unitPrice = (l: Line) => priceFor(receipt, l.unit_price_cents, l.billing_indicator);
  const subtotal = lines.reduce((sum, l) => sum + unitPrice(l) * l.quantity, 0);
  const discount = discountCents(subtotal, discountPercent);
  const total = subtotal - discount;
  const needsAuth = discountNeedsAuthorization(discountPercent);
  const cashCents = method === "mixed" ? parseRdToCents(cashText) : null;
  const transferCents = method === "mixed" ? parseRdToCents(transferText) : null;
  const mixedOk = method !== "mixed" || (cashCents !== null && transferCents !== null && cashCents + transferCents === total);
  // Mostrador exige el nombre del cliente (así cuenta en "Mejores clientes"); en WhatsApp es opcional.
  const needsCustomer = channel === "counter";
  // Con factura fiscal, el nombre del comprador ya sirve como cliente: no se escribe dos veces.
  const customerName = customer.trim() || receipt.party.name.trim().slice(0, 120);
  const customerMissing = needsCustomer && !customerName;
  const moreShown = moreOpen || needsAuth;
  const moreSummary = [
    channels.includes("whatsapp") ? CHANNEL_LABEL[channel] : null,
    note.trim() ? "Con nota" : null,
    discountPercent > 0 ? `Descuento ${discountPercent} %` : "Sin descuento",
  ].filter(Boolean).join(" · ");
  const needsBank = (method === "transfer" || (method === "mixed" && (transferCents ?? 0) > 0)) && banks.some((b) => b.is_active);
  // El botón de cobrar está arriba y los campos debajo: si no deja cobrar, dice qué falta.
  const chargeHint = !shift
    ? "Abre un turno para cobrar."
    : customerMissing
      ? "Falta el nombre del cliente."
      : needsBank && !bank
        ? "Elige el banco de la transferencia."
        : !mixedOk
          ? `Efectivo + transferencia debe sumar ${formatRD(total)}.`
          : needsAuth && !adminPassword
            ? "Falta la contraseña del admin para el descuento."
            : null;

  function addItem(item: CatalogItem) {
    setIssued(null);
    setSoldId(null);
    setLines((prev) => {
      const found = prev.find((l) => l.catalog_item_id === item.id);
      if (found) return prev.map((l) => (l === found ? { ...l, quantity: Math.min(1000, l.quantity + 1) } : l));
      return [...prev, { key: item.id, catalog_item_id: item.id, name: item.name, unit_price_cents: item.price_cents, quantity: 1, billing_indicator: item.billing_indicator ?? 1 }];
    });
  }

  function setQty(key: string, quantity: number) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, quantity } : l)));
  }

  function resetCart() {
    setLines([]);
    setNote("");
    setCashText("");
    setTransferText("");
    setMethod("cash");
    setBank("");
    setChannel("counter");
    setCustomer("");
    setDiscountPercent(0);
    setAdminPassword("");
    setReceiptChoice(NO_RECEIPT);
  }

  function changeDiscount(percent: number) {
    setDiscountPercent(percent);
    setAdminPassword("");
    // El total cambia: el reparto del pago mixto se vuelve a escribir.
    setCashText("");
    setTransferText("");
  }

  async function confirmSale() {
    setSaleError(null);
    if (!shift) return setSaleError("No hay turno abierto.");
    if (lines.length === 0 || total <= 0) return setSaleError("Agrega al menos un producto.");
    if (customerMissing) return setSaleError("Escribe el nombre del cliente.");
    if (!mixedOk) return setSaleError("Efectivo + transferencia debe ser igual al total.");
    if (needsBank && !bank) return setSaleError("Elige el banco de la transferencia.");
    if (needsAuth && !adminPassword) return setSaleError(`Un descuento de más de ${FREE_DISCOUNT_PERCENT} % necesita la contraseña del admin.`);
    const missing = receiptProblem(fiscal.info, receipt, total);
    if (missing) return setSaleError(missing);
    setSaving(true);
    try {
      const sale = await api<{ id: string; receipt: IssuedReceipt | null }>("/api/sales", {
        body: {
          channel,
          customer_name: customerName || null,
          payment_method: method,
          cash_cents: cashCents ?? undefined,
          transfer_cents: transferCents ?? undefined,
          transfer_bank: needsBank ? bank : undefined,
          note: note.trim() || null,
          discount_percent: discountPercent,
          admin_password: needsAuth ? adminPassword : undefined,
          fiscal: fiscal.info ? receiptBody(receipt) : undefined,
          items: lines.map((l) =>
            l.catalog_item_id
              ? { catalog_item_id: l.catalog_item_id, quantity: l.quantity }
              : { catalog_item_id: null, item_name: l.name, unit_price_cents: l.unit_price_cents, quantity: l.quantity, billing_indicator: l.billing_indicator },
          ),
        },
      });
      toast.show(`Venta registrada · ${formatRD(total)}`);
      setCharged(total);
      // En el teléfono, una vibración corta (si el equipo la tiene y no se pidió menos movimiento).
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate?.(40);
      setIssued(sale.receipt);
      setSoldId(sale.id);
      resetCart();
      // La venta ya quedó guardada: la lista y los totales se actualizan por detrás.
      void loadSales();
      void refreshShift();
    } catch (e) {
      setSaleError((e as Error).message);
      setAdminPassword("");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {!shift && (
        <EmptyState
          icon={DoorOpen}
          title="Abre tu primer turno para registrar ventas"
          text="Sin un turno abierto no se pueden cobrar ventas. Indica quién abre y con cuánto efectivo empieza la caja."
          action={
            <Link
              href="/flujo-de-caja"
              className={linkButtonClass}
            >
              Abrir turno
            </Link>
          }
        />
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_21.25rem] xl:grid-cols-[minmax(0,1fr)_23.75rem]">
        {/* Productos */}
        <Card className="flex min-w-0 flex-col">
          <div className="flex flex-col gap-3 p-4 sm:p-5 2xl:flex-row 2xl:items-center">
            <SearchInput label="Buscar productos" value={search} onChange={(e) => setSearch(e.target.value)} />
            <div className="flex gap-2">
              <select
                aria-label="Filtrar por categoría"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={cx(inputClass, "select-field w-auto min-w-0 flex-1")}
              >
                <option value="all">Todas las categorías</option>
                {categories.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              <Button variant="soft" onClick={() => setFreeOpen(true)}>
                <Plus aria-hidden /> Producto libre
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-6 px-4 pb-5 sm:px-5">
            {catalogError && <Alert tone="error">{catalogError}</Alert>}
            {grouped.length === 0 && !catalogError && catalog.length === 0 && (
              <EmptyState
                title="Aún no tienes productos en tu catálogo"
                text="Crea tu primer producto para empezar a vender."
                action={
                  canManage ? (
                    <Link
                      href="/catalogo"
                      className={linkButtonClass}
                    >
                      Crear mi primer producto
                    </Link>
                  ) : (
                    <p className="text-xs text-pos-slate">Pídele al dueño o a un administrador que cree los productos.</p>
                  )
                }
              />
            )}
            {grouped.length === 0 && !catalogError && catalog.length > 0 && <Empty>No hay productos que coincidan.</Empty>}
            {grouped.map(([cat, items]) => (
              <section key={cat}>
                <h3 data-swatch-index={swatches.get(cat) ?? 0} className="mb-3 flex items-center gap-2 text-label font-semibold text-pos-slate">
                  <span aria-hidden className="swatch-stripe h-2 w-2 rounded-full" />
                  {items[0].category_name}
                </h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-4">
                  {items.map((item) => {
                    const inCart = lines.find((l) => l.catalog_item_id === item.id)?.quantity ?? 0;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => addItem(item)}
                        data-swatch-index={swatches.get(item.category) ?? 0}
                        className={cx(
                          "relative flex min-h-28 flex-col justify-between gap-3 overflow-hidden rounded-card border p-4 pt-5 text-left shadow-card transition-[border-color,box-shadow,background-color,scale] hover:border-pos-brand hover:shadow-hover active:scale-[0.97] active:bg-pos-brand-soft",
                          inCart ? "border-pos-brand bg-pos-brand-soft/60 ring-1 ring-pos-brand" : "border-pos-edge bg-pos-input",
                        )}
                      >
                        {/* Franja y la inicial en el color de su categoría: se reconoce antes de leer. */}
                        <span aria-hidden className="swatch-stripe absolute inset-x-0 top-0 h-1" />
                        <span className="flex items-start gap-3">
                          <span aria-hidden className="swatch-chip flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-label font-semibold">
                            {productInitial(item.name)}
                          </span>
                          <span className="min-w-0 text-sm leading-snug font-semibold text-pos-ink">{item.name}</span>
                        </span>
                        <span className="text-body font-semibold text-pos-ink">
                          <Amount value={formatRD(item.price_cents)} />
                        </span>
                        {inCart > 0 && (
                          <span key={inCart} className="anim-pop absolute top-2 right-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-pos-brand px-1.5 text-xs font-semibold text-white tabular-nums">
                            {inCart}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </Card>

        {/* Detalle de venta */}
        <Card data-cobrar={lines.length} className="flex scroll-mt-20 flex-col self-start lg:sticky lg:top-24">
          <CardTitle
            action={
              lines.length > 0 && (
                <Button variant="ghost" size="sm" onClick={resetCart}>
                  <Trash2 aria-hidden /> Vaciar
                </Button>
              )
            }
          >
            Detalle de venta
          </CardTitle>
          <div className="flex flex-col gap-4 p-6">
            {/* Lo que manda en Venta: el total y el botón de cobrar, arriba y siempre a la vista (en el teléfono quedan fijos
                al bajar por el detalle). */}
            <div className="sticky top-[calc(3.75rem+env(safe-area-inset-top))] z-10 -mx-6 -mt-6 flex flex-col gap-3 border-b border-pos-line bg-pos-card/95 px-6 pt-6 pb-4 backdrop-blur-sm md:top-[calc(var(--spacing-topbar)+env(safe-area-inset-top))] lg:static lg:bg-pos-card">
              <div className="@container flex items-baseline justify-between gap-4">
                <span className="text-label font-semibold text-pos-slate">Total</span>
                <span className="min-w-0 text-[length:min(var(--text-hero),15cqi)] leading-none font-light tracking-[-0.02em] text-pos-ink" aria-live="polite">
                  <Amount value={formatRD(total)} />
                </span>
              </div>
              {discount > 0 && (
                <p className="flex justify-between gap-4 text-label text-pos-slate tabular-nums">
                  <span>Subtotal {formatRD(subtotal)}</span>
                  <span>Descuento ({discountPercent} %) −{formatRD(discount)}</span>
                </p>
              )}
              {charged !== null ? (
                <p role="status" className="anim-line flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-pos-ok-solid px-5 text-base font-semibold text-white">
                  <Check aria-hidden className="h-[1.15em] w-[1.15em]" /> Cobrado {formatRD(charged)}
                </p>
              ) : (
              <Button variant="charge" size="lg" disabled={!shift || saving || lines.length === 0 || customerMissing || !mixedOk || (needsBank && !bank) || (needsAuth && !adminPassword)} onClick={confirmSale} className="w-full">
                <Check aria-hidden /> {saving ? "Guardando…" : total > 0 ? `Cobrar ${formatRD(total)}` : "Cobrar"}
              </Button>
              )}
              {lines.length > 0 && !saving && chargeHint && <p className="text-center text-label text-pos-slate">{chargeHint}</p>}
              {saleError && <Alert tone="error">{saleError}</Alert>}
              {issued ? <IssuedNotice receipt={issued} /> : soldId && <ReceiptNotice saleId={soldId} />}
            </div>

            <div className="flex flex-col divide-y divide-pos-line rounded-2xl border border-pos-edge">
              {lines.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-pos-slate">Toca un producto para agregarlo.</p>
              ) : (
                lines.map((l) => (
                  <div key={l.key} className="flex flex-col gap-1.5 px-3 py-2.5">
                    <div className="flex items-start gap-2">
                      <p className="min-w-0 flex-1 text-sm leading-snug font-medium break-words">
                        {l.name} {!l.catalog_item_id && <span className="text-xs font-normal text-pos-slate">(libre)</span>}
                      </p>
                      <button type="button" aria-label={`Quitar ${l.name}`} onClick={() => setLines((p) => p.filter((x) => x.key !== l.key))} className="-mt-1.5 -mr-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-pos-slate hover:bg-pos-fill hover:text-pos-ink">
                        <X aria-hidden className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <QtyInput size="sm" min={1} value={l.quantity} onChange={(n) => setQty(l.key, n)} label={l.name} />
                      <span className="text-xs text-pos-slate tabular-nums">× {formatRD(unitPrice(l))}</span>
                      <span className="ml-auto text-sm font-semibold whitespace-nowrap tabular-nums">{formatRD(unitPrice(l) * l.quantity)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <Field label={needsCustomer ? "Cliente" : "Cliente (opcional)"}>
              {(id) => (
                <Input
                  id={id}
                  value={customer}
                  onChange={(e) => setCustomer(e.target.value)}
                  maxLength={120}
                  autoComplete="off"
                  required={needsCustomer}
                  placeholder="Nombre del cliente"
                />
              )}
            </Field>

            {fiscal.available && <ReceiptPicker fiscal={fiscal} value={receiptChoice} onChange={setReceiptChoice} totalCents={total} />}

            <Field label="Método de pago">
              {() => (
                <Segmented<Method>
                  label="Método de pago"
                  size={fiscal.available ? "sm" : "md"}
                  value={method}
                  onChange={(m) => {
                    setMethod(m);
                    setCashText("");
                    setTransferText("");
                  }}
                  options={[
                    { value: "cash", label: "Efectivo" },
                    ...(fiscal.available ? [{ value: "card" as const, label: "Tarjeta" }] : []),
                    // Con cuatro opciones, el nombre completo no cabe en un celular pequeño.
                    { value: "transfer", label: fiscal.available ? "Transf." : "Transferencia" },
                    { value: "mixed", label: "Mixto" },
                  ]}
                />
              )}
            </Field>

            {method === "mixed" && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Efectivo">
                  {(id) => (
                    <MoneyInput
                      id={id}
                      value={cashText}
                      onChange={(e) => {
                        setCashText(e.target.value);
                        const c = parseRdToCents(e.target.value);
                        if (c !== null && c <= total) setTransferText(centsToPlain(total - c));
                      }}
                    />
                  )}
                </Field>
                <Field label="Transferencia">
                  {(id) => (
                    <MoneyInput
                      id={id}
                      value={transferText}
                      onChange={(e) => {
                        setTransferText(e.target.value);
                        const t = parseRdToCents(e.target.value);
                        if (t !== null && t <= total) setCashText(centsToPlain(total - t));
                      }}
                    />
                  )}
                </Field>
                {!mixedOk && total > 0 && (cashText || transferText) && (
                  <p className="col-span-2 text-xs font-medium text-pos-ink">Efectivo + transferencia debe sumar {formatRD(total)}.</p>
                )}
              </div>
            )}

            {(method === "transfer" || method === "mixed") && <BankPicker banks={banks} value={bank} onChange={setBank} error={banksError} />}

            {/* Canal, nota y descuento: se usan poco, van plegados. Se abren solos si el descuento pide la contraseña del admin. */}
            <div className="rounded-2xl border border-pos-edge">
              <button
                type="button"
                aria-expanded={moreShown}
                aria-controls="venta-mas-opciones"
                onClick={() => setMoreOpen((o) => !o)}
                disabled={needsAuth}
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-4 py-2 text-left text-body font-semibold text-pos-ink hover:bg-pos-hover disabled:cursor-default disabled:hover:bg-transparent"
              >
                <span className="min-w-0">
                  Más opciones
                  <span className="block truncate text-label font-normal text-pos-slate">{moreSummary}</span>
                </span>
                <ChevronDown aria-hidden className={cx("h-5 w-5 shrink-0 text-pos-slate transition-transform", moreShown && "rotate-180")} />
              </button>
              {moreShown && (
                <div id="venta-mas-opciones" className="flex flex-col gap-4 border-t border-pos-line p-4">
                {channels.includes("whatsapp") && (
                  <Field label="Canal">
                    {() => (
                      <Segmented<Channel>
                        label="Canal"
                        value={channel}
                        onChange={setChannel}
                        options={[
                          { value: "counter", label: CHANNEL_LABEL.counter },
                          { value: "whatsapp", label: CHANNEL_LABEL.whatsapp },
                        ]}
                      />
                    )}
                  </Field>
                )}

                <Field label="Nota (opcional)">
                  {(id) => <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder={channel === "whatsapp" ? "Dirección, hora de entrega…" : ""} />}
                </Field>

                <Field
                  label="Descuento"
                  hint={needsAuth ? "Más de 5 %: necesita la autorización del admin." : "Hasta 5 % sin autorización. Máximo 10 %."}
                >
                  {(id) => (
                    <Select id={id} value={discountPercent} onChange={(e) => changeDiscount(Number(e.target.value))}>
                      {DISCOUNT_OPTIONS.map((p) => (
                        <option key={p} value={p}>
                          {p === 0 ? "Sin descuento" : `${p} %${discountNeedsAuthorization(p) ? " · requiere admin" : ""}`}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>

                {needsAuth && (
                  <Field label="Contraseña del admin">
                    {(id) => (
                      <Input
                        id={id}
                        type="password"
                        autoComplete="off"
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        maxLength={200}
                        placeholder="El admin la escribe para autorizar"
                      />
                    )}
                  </Field>
                )}

                </div>
              )}
            </div>

          </div>
        </Card>
      </div>

      {/* Ventas del turno */}
      {shift && totals && (
        <TotalCard
          label="Ventas del turno"
          value={formatRD(totals.sales_total_cents)}
          sub={`${totals.sales_count} ${totals.sales_count === 1 ? "venta pagada" : "ventas pagadas"}`}
          tone="income"
          rows={[
            { label: "En efectivo", value: formatRD(totals.sales_cash_cents) },
            { label: "Por transferencia", value: formatRD(totals.sales_transfer_cents) },
          ]}
        />
      )}
      <Card>
        <CardTitle action={<span className="text-label text-pos-slate">{sales.filter((s) => s.status === "paid").length} pagadas</span>}>
          Ventas del turno
        </CardTitle>
        {sales.length === 0 ? (
          <Empty>{shift ? "Todavía no hay ventas en este turno." : "Sin turno abierto."}</Empty>
        ) : (
          <>
          <ul className="divide-y divide-pos-line md:hidden lg:block xl:hidden">
            {sales.map((s) => {
              const voided = s.status === "voided";
              return (
                <li key={s.id} className={cx("flex items-start gap-3 px-5 py-3.5 text-sm", voided && "text-pos-slate")}>
                  <div className="min-w-0 flex-1">
                    <p className="leading-snug font-medium break-words">{s.items.map((i) => `${i.quantity}× ${i.item_name}`).join(", ")}</p>
                    <p className="mt-0.5 text-label text-pos-slate">
                      {formatTime(s.created_at)} · {CHANNEL_LABEL[s.channel]}{s.customer_name ? ` · ${s.customer_name}` : ""} · {paymentLabel(s, bankName)}
                    </p>
                    {s.discount_cents > 0 && (
                      <p className="text-label text-pos-slate">
                        Desc. {s.discount_percent} %{s.discount_authorized ? " · admin" : ""}
                      </p>
                    )}
                    {s.note && <p className="text-label break-words text-pos-slate">Nota: {s.note}</p>}
                    <SaleReceipt sale={s} />
                    {voided && <p className="text-label break-words">Motivo: {s.void_reason}</p>}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <p className={cx("font-semibold whitespace-nowrap tabular-nums", voided ? "line-through" : "text-pos-ok-ink")}>{formatRD(s.total_cents)}</p>
                    {voided ? (
                      <Badge tone="danger">Anulada</Badge>
                    ) : (
                      canManage && (
                        <Button size="sm" variant="ghost" className="-mr-3" onClick={() => setVoiding(s)}>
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
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-xs text-pos-slate">
                  <th className="px-5 py-2.5 font-medium">Hora</th>
                  <th className="px-3 py-2.5 font-medium">Canal</th>
                  <th className="px-3 py-2.5 font-medium">Productos</th>
                  <th className="px-3 py-2.5 font-medium">Pago</th>
                  <th className="px-3 py-2.5 text-right font-medium">Total ({getCurrencySymbol()})</th>
                  <th className="px-5 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-pos-line">
                {sales.map((s) => (
                  <tr key={s.id} className={s.status === "voided" ? "text-pos-slate" : ""}>
                    <td className="px-5 py-3 whitespace-nowrap">{formatTime(s.created_at)}</td>
                    <td className="px-3 py-3">
                      <Badge tone="brand">{CHANNEL_LABEL[s.channel]}</Badge>
                    </td>
                    <td className="max-w-[280px] px-3 py-3">
                      <p className="truncate">{s.items.map((i) => `${i.quantity}× ${i.item_name}`).join(", ")}</p>
                      {s.customer_name && <p className="truncate text-xs text-pos-slate">Cliente: {s.customer_name}</p>}
                      {s.note && <p className="truncate text-xs text-pos-slate">Nota: {s.note}</p>}
                      <SaleReceipt sale={s} />
                      {s.status === "voided" && <p className="truncate text-xs">Motivo: {s.void_reason}</p>}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">{paymentLabel(s, bankName)}</td>
                    <td className={cx("px-3 py-3 text-right font-semibold whitespace-nowrap tabular-nums", s.status === "voided" ? "line-through" : "text-pos-ok-ink")}>
                      {formatRD(s.total_cents)}
                      {s.discount_cents > 0 && (
                        <span className="block text-xs font-normal text-pos-slate no-underline">
                          Desc. {s.discount_percent} %{s.discount_authorized ? " · admin" : ""}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {s.status === "paid" ? (
                        canManage && (
                          <Button size="sm" variant="ghost" onClick={() => setVoiding(s)}>
                            <Ban aria-hidden /> Anular
                          </Button>
                        )
                      ) : (
                        <Badge tone="danger">Anulada</Badge>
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

      <FreeProductDialog
        open={freeOpen}
        onClose={() => setFreeOpen(false)}
        withItbis={!!fiscal.info}
        onAdd={(name, cents, indicator) => {
          setIssued(null);
          setSoldId(null);
          setLines((prev) => [...prev, { key: `libre-${crypto.randomUUID()}`, catalog_item_id: null, name, unit_price_cents: cents, quantity: 1, billing_indicator: indicator }]);
          setFreeOpen(false);
        }}
      />
      <VoidDialog
        open={!!voiding}
        what={voiding ? `venta de ${formatRD(voiding.total_cents)}` : "venta"}
        onClose={() => setVoiding(null)}
        onConfirm={async (reason) => {
          const d = await api<{ credit_note: string | null }>(`/api/sales/${voiding!.id}/void`, { body: { void_reason: reason, void_code: voiding!.receipt ? voidCode : undefined } });
          toast.show(d.credit_note ? `Venta anulada · nota de crédito ${d.credit_note}` : "Venta anulada");
          await Promise.all([loadSales(), refreshShift()]);
        }}
      >
        {voiding?.receipt && (
          <Field label={`Motivo para la DGII (${voiding.receipt.ncf})`}>{(id) => <VoidCodeSelect id={id} value={voidCode} onChange={setVoidCode} />}</Field>
        )}
      </VoidDialog>
      {toast.node}
    </div>
  );
}

/** Comprobante de una venta en la lista, con enlace para imprimirlo. Sin comprobante vigente, su recibo simple. */
function SaleReceipt({ sale }: { sale: Sale }) {
  if (!sale.receipt) return <ReceiptButton saleId={sale.id} />;
  return (
    <a
      href={`/api/fiscal/receipts/${sale.receipt.id}/ticket?print=1`}
      target="_blank"
      rel="noopener"
      title={`Imprimir ${sale.receipt.label}`}
      className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-pos-link underline-offset-2 hover:underline"
    >
      <Printer aria-hidden className="h-3.5 w-3.5" /> {sale.receipt.ncf}
    </a>
  );
}

function FreeProductDialog({
  open,
  onClose,
  onAdd,
  withItbis,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (name: string, cents: number, indicator: Indicator) => void;
  /** Pregunta la tasa de ITBIS: solo si el negocio da comprobantes. */
  withItbis: boolean;
}) {
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [indicator, setIndicator] = useState<Indicator>(1);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setName("");
      setPrice("");
      setIndicator(1);
      setError(null);
    }
  }, [open]);
  return (
    <Modal open={open} title="Producto libre" onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const cents = parseRdToCents(price);
          if (!name.trim()) return setError("Escribe el nombre.");
          if (cents === null || cents <= 0) return setError("Escribe un precio válido (máximo 2 decimales).");
          onAdd(name.trim(), cents, indicator);
        }}
      >
        <Field label="Nombre">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={150} autoFocus />}</Field>
        <Field label="Precio">{(id) => <MoneyInput id={id} value={price} onChange={(e) => setPrice(e.target.value)} />}</Field>
        {withItbis && <Field label="ITBIS incluido en el precio">{(id) => <ItbisSelect id={id} value={indicator} onChange={setIndicator} />}</Field>}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary">
            Agregar al carrito
          </Button>
        </div>
      </form>
    </Modal>
  );
}
