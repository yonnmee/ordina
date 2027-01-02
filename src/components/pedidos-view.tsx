"use client";

import { Check, Clock, HandCoins, Plus, RefreshCw, Truck } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useNewParam } from "./new-menu";
import { api } from "@/lib/client";
import {
  appOrderReference,
  formatOrderNumber,
  FULFILLMENT_LABEL,
  ORDER_STATE_LABEL,
  ORDER_STATE_OPTIONS,
  orderState,
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHODS,
  type OrderState,
  type PaymentMethod,
} from "@/lib/labels";
import { formatRD, parseRdToCents } from "@/lib/money";
import { orderBalance } from "@/lib/business";
import { formatDateTimeShort } from "@/lib/time";
import type { CatalogItem, Order, OrderDeposit } from "@/lib/types";
import { BankPicker, useBanks } from "./banks";
import { CASH_DEPOSIT, type DepositHow, DepositMethod, useDepositProblem } from "./deposit-fields";
import { ColumnResizer, useColumnWidths, type ColumnDef } from "./column-resize";
import { effectiveChoice, type IssuedReceipt, IssuedNotice, NO_RECEIPT, receiptBody, ReceiptPicker, receiptProblem, useSaleFiscal } from "./fiscal-sale";
import { ReceiptButton, ReceiptNotice } from "./sale-receipt";
import { useShift } from "./shift-context";
import { useBusiness } from "./business-context";
import { Alert, Button, Card, CardTitle, cx, Empty, Field, Input, Kpi, Modal, MoneyInput, QtyInput, SearchInput, Segmented, Textarea, useToast, Amount, VoidDialog } from "./ui";
import { updateApi, useApi } from "./use-api";

type StatusFilter = OrderState | "unpaid" | "all";

type ColumnKey = "number" | "customer" | "created" | "delivery" | "qty" | "item" | "price" | "taken_by" | "total" | "payment" | "method" | "state";
const COLUMNS: readonly ColumnDef<ColumnKey>[] = [
  { key: "number", label: "No. Orden", width: 80, min: 60 },
  { key: "customer", label: "Cliente", width: 104, min: 70 },
  { key: "created", label: "Entró", width: 86, min: 86 },
  { key: "delivery", label: "Entrega", width: 86, min: 86 },
  { key: "qty", label: "Cant.", width: 50, min: 50, align: "right" },
  { key: "item", label: "Descripción", width: 120, min: 80 },
  { key: "price", label: "Precio", width: 84, min: 70, align: "right" },
  { key: "taken_by", label: "Tomado por", width: 90, min: 60 },
  { key: "total", label: "Total", width: 108, min: 80, align: "right" },
  { key: "payment", label: "Pago", width: 112, min: 80 },
  { key: "method", label: "Método de pago", width: 132, min: 90 },
  { key: "state", label: "Estado", width: 112, min: 80 },
];

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "pending", label: "Pendientes" },
  { value: "unpaid", label: "Por cobrar" },
  { value: "delivered", label: "Entregados" },
  { value: "cancelled", label: "Cancelados" },
  { value: "all", label: "Todos" },
];

function matchesStatus(order: Order, filter: StatusFilter) {
  if (filter === "all") return true;
  if (filter === "unpaid") return order.status !== "cancelled" && !order.paid;
  return orderState(order.status) === filter;
}

/** "000124", o la referencia A-XXXXXX de pedidos de la app de antes del número. */
function orderLabel(o: Order): string | null {
  if (o.order_number !== null) return formatOrderNumber(o.order_number);
  if (o.channel === "app") return appOrderReference(o.id);
  return null;
}

/** Columna "Entrega": fecha y hora pactadas y, si ya se entregó, cuándo se entregó de verdad. */
function DeliveryCell({ order: o }: { order: Order }) {
  if (o.scheduled_for) {
    return (
      <>
        <p>{formatDateTimeShort(o.scheduled_for)}</p>
        {o.delivered_at && <p className="text-xs text-pos-slate">Entregado {formatDateTimeShort(o.delivered_at)}</p>}
      </>
    );
  }
  if (o.delivered_at) {
    return (
      <>
        <p>{formatDateTimeShort(o.delivered_at)}</p>
        <p className="text-xs text-pos-slate">Entregado</p>
      </>
    );
  }
  return <span className="text-pos-slate">{orderState(o.status) === "pending" ? "Lo antes posible" : "—"}</span>;
}

/** Menú desplegable compacto para las celdas de la tabla (mismo estilo de los botones). */
function CellSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
  tone = "neutral",
  placeholder,
  className,
}: {
  label: string;
  value: T | "";
  options: { value: T; label: string; disabled?: boolean }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  tone?: "neutral" | "amber" | "green" | "rose";
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={cx("relative inline-flex", className)}>
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as T)}
        className={cx(
          "h-10 w-full cursor-pointer md:h-9 appearance-none rounded-full border py-0 pr-7 pl-3 text-base text-ellipsis md:pr-6 md:pl-2.5 md:text-xs font-semibold transition-colors",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pos-brand disabled:cursor-not-allowed disabled:opacity-70",
          tone === "amber" && "border-pos-amber-ink/20 bg-pos-amber-soft text-pos-amber-ink hover:border-pos-amber-ink/60",
          tone === "green" && "border-pos-ok/40 bg-pos-ok-soft text-pos-ok-ink hover:border-pos-ok",
          tone === "rose" && "border-pos-rose/30 bg-pos-rose-soft text-pos-rose-ink hover:border-pos-rose",
          tone === "neutral" && "border-pos-edge bg-pos-soft text-pos-ink hover:border-pos-brand",
        )}
      >
        {placeholder !== undefined && value === "" && (
          <option value="" disabled>
            {placeholder}
          </option>
        )}
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled} className="bg-pos-card text-pos-ink">
            {o.label}
          </option>
        ))}
      </select>
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-2 h-3.5 w-3.5 -translate-y-1/2 text-pos-slate"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
      >
        <path d="m6 9 6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

const STATE_TONE: Record<OrderState, "amber" | "green" | "rose"> = { pending: "amber", delivered: "green", cancelled: "rose" };

const NO_ORDERS: Order[] = [];
const NO_ITEMS: CatalogItem[] = [];

export function PedidosView() {
  const { shift, loading: shiftLoading, error: shiftError, refresh: refreshShift } = useShift();
  // Solo si se sabe que la caja está cerrada; si no se pudo consultar, decide el servidor.
  const noShift = !shift && !shiftLoading && !shiftError;
  const toast = useToast();
  const columns = useColumnWidths("ordina.pedidos.columnas", COLUMNS);
  const { data, loading, error: loadError, reload: load } = useApi<{ orders: Order[] }>("/api/orders");
  const orders = data?.orders ?? NO_ORDERS;
  const [status, setStatus] = useState<StatusFilter>("pending");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  useNewParam(() => setCreating(true));
  const [paying, setPaying] = useState<Order | null>(null);
  const [issued, setIssued] = useState<IssuedReceipt | null>(null);
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const [soldId, setSoldId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  // Se busca en la lista vigente: al registrar o anular un abono, los datos abiertos cambian también.
  const detail = orders.find((o) => o.id === detailId) ?? null;

  const counts = useMemo(() => {
    const map = new Map<StatusFilter, number>();
    for (const f of STATUS_FILTERS) map.set(f.value, orders.filter((o) => matchesStatus(o, f.value)).length);
    return map;
  }, [orders]);
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter(
      (o) =>
        matchesStatus(o, status) &&
        (!q ||
          o.customer_name.toLowerCase().includes(q) ||
          (o.customer_phone ?? "").includes(q) ||
          (o.taken_by ?? "").toLowerCase().includes(q) ||
          (orderLabel(o) ?? "").toLowerCase().includes(q) ||
          o.items.some((i) => i.item_name.toLowerCase().includes(q))),
    );
  }, [orders, status, search]);

  const pending = orders.filter((o) => orderState(o.status) === "pending");
  const unpaid = orders.filter((o) => o.status !== "cancelled" && !o.paid);
  const deliveredUnpaid = unpaid.filter((o) => o.status === "delivered");
  const unpaidCents = unpaid.reduce((s, o) => s + orderBalance(o), 0);

  async function changeState(order: Order, to: OrderState) {
    if (to === orderState(order.status)) return;
    if (to === "cancelled") return setCancelling(order);
    setBusyId(order.id);
    setRowError(null);
    try {
      await api(`/api/orders/${order.id}/state`, { body: { from: order.status, to } });
      toast.show(`${order.customer_name}: ${ORDER_STATE_LABEL[to]}`);
    } catch (e) {
      setRowError((e as Error).message);
    } finally {
      setBusyId(null);
      // El turno también: si otro equipo lo abrió o lo cerró, la pantalla se pone al día.
      await Promise.all([load(), refreshShift()]);
    }
  }

  async function changeMethod(order: Order, method: PaymentMethod) {
    setBusyId(order.id);
    setRowError(null);
    // Se ve el cambio al instante; si falla, la lista se vuelve a leer.
    updateApi<{ orders: Order[] }>("/api/orders", (d) => ({ ...d, orders: d.orders.map((o) => (o.id === order.id ? { ...o, payment_method: method } : o)) }));
    try {
      await api(`/api/orders/${order.id}/method`, { body: { method } });
    } catch (e) {
      setRowError((e as Error).message);
      await load();
    } finally {
      setBusyId(null);
    }
  }

  // Los mismos controles sirven a la tabla (computadora) y a las tarjetas (móvil).
  function paymentControl(o: Order) {
    const busy = busyId === o.id;
    const voidedSale = !!o.sale_id && o.sale_status === "voided";
    return o.status === "cancelled" && !o.paid ? (
      <span className="text-pos-slate">—</span>
    ) : (
      <div className="flex flex-col items-start gap-1">
        <CellSelect<"paid" | "pending">
          label={`Pago del pedido de ${o.customer_name}`}
          className="w-full max-w-[128px]"
          value={o.paid ? "paid" : "pending"}
          tone={o.paid ? "green" : "amber"}
          disabled={busy || o.paid}
          options={[
            { value: "pending", label: "Pendiente" },
            { value: "paid", label: "Pago" },
          ]}
          onChange={(v) => {
            if (v === "paid") setPaying(o);
          }}
        />
        {o.paid && o.sale_id && <ReceiptButton saleId={o.sale_id} />}
        {o.paid && !o.sale_id && <p className="text-[11px] text-pos-slate">Cobrado aparte</p>}
        {voidedSale && !o.paid && <p className="text-[11px] text-pos-slate">Venta anulada</p>}
      </div>
    );
  }

  function methodControl(o: Order) {
    return o.paid || o.status === "cancelled" ? (
      <span className={cx(!o.payment_method && "text-pos-slate")}>{o.payment_method ? PAYMENT_METHOD_LABEL[o.payment_method] : "—"}</span>
    ) : (
      <CellSelect<PaymentMethod>
        label={`Método de pago del pedido de ${o.customer_name}`}
        className="w-full max-w-[150px]"
        value={o.payment_method ?? ""}
        placeholder="Elegir"
        disabled={busyId === o.id}
        options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABEL[m] }))}
        onChange={(m) => changeMethod(o, m)}
      />
    );
  }

  function stateControl(o: Order) {
    const state = orderState(o.status);
    const busy = busyId === o.id;
    return (
      <>
        <CellSelect<OrderState>
          label={`Estado del pedido de ${o.customer_name}`}
          className="w-full max-w-[130px]"
          value={state}
          tone={STATE_TONE[state]}
          disabled={busy}
          options={ORDER_STATE_OPTIONS.map((s) => {
            const blocked = s === "delivered" && state !== "delivered" && noShift;
            return { value: s, label: blocked ? "Entregado (abre un turno)" : ORDER_STATE_LABEL[s], disabled: blocked };
          })}
          onChange={(to) => changeState(o, to)}
        />
        {busy && <p className="mt-1 text-[11px] text-pos-slate">Guardando…</p>}
        {state === "delivered" && !o.paid && <p className="mt-1 text-[11px] text-pos-slate">Falta cobrar</p>}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {noShift && (
        <Alert>
          Sin turno abierto puedes crear y cancelar pedidos, pero para marcarlos como entregados o pagados{" "}
          <Link href="/flujo-de-caja" className="font-semibold text-pos-link underline underline-offset-2">
            abre un turno
          </Link>
          .
        </Alert>
      )}
      {issued ? <IssuedNotice receipt={issued} /> : soldId && <ReceiptNotice saleId={soldId} />}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <SearchInput label="Buscar pedidos" placeholder="Cliente, teléfono, No. Orden o producto" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Button variant="primary" onClick={() => setCreating(true)} className="whitespace-nowrap">
          <Plus aria-hidden /> Nuevo pedido
        </Button>
      </div>

      <div role="radiogroup" aria-label="Filtrar por estado" className="-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {STATUS_FILTERS.map((f) => {
          const on = f.value === status;
          return (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setStatus(f.value)}
              className={cx(
                "inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors",
                on ? "border-pos-brand bg-pos-brand font-semibold text-white shadow-[0_1px_4px_rgb(8_102_232/0.3)]" : "border-pos-edge bg-pos-card text-pos-ink hover:border-pos-brand",
              )}
            >
              {f.label}
              <span className={cx("text-[13px] tabular-nums", on ? "text-white" : "text-pos-slate")}>
                {counts.get(f.value) ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Kpi icon={Clock} label="Pedidos pendientes" value={String(pending.length)} sub="Por entregar" />
        <Kpi icon={Truck} label="Entregados sin cobrar" value={String(deliveredUnpaid.length)} />
        <Kpi tone="amber" icon={HandCoins} label="Por cobrar" value={formatRD(unpaidCents)} sub="Pedidos sin pagar, menos abonos" />
      </div>

      <Card className="min-w-0">
        <CardTitle
          action={
            <div className="flex gap-1">
              {columns.customized && (
                <Button size="sm" variant="ghost" onClick={columns.resetAll}>
                  Restablecer columnas
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => load()}>
                <RefreshCw aria-hidden /> Actualizar
              </Button>
            </div>
          }
        >
          Pedidos
        </CardTitle>
        {rowError && (
          <div className="px-5 pt-4">
            <Alert tone="error">{rowError}</Alert>
          </div>
        )}
        {loadError ? (
          <div className="flex flex-col items-start gap-3 p-5">
            <Alert tone="error">{loadError}</Alert>
            <Button size="sm" onClick={() => load()}>
              Reintentar
            </Button>
          </div>
        ) : loading ? (
          <Empty>Cargando pedidos…</Empty>
        ) : visible.length === 0 ? (
          <Empty>{orders.length ? "Ningún pedido coincide con los filtros." : "Todavía no hay pedidos. Crea el primero con Nuevo pedido."}</Empty>
        ) : (
          <>
          <ul className="divide-y divide-pos-line md:hidden">
            {visible.map((o) => {
              const label = orderLabel(o);
              const cancelled = o.status === "cancelled";
              return (
                <li key={o.id} className={cx("flex flex-col gap-3 px-5 py-4 text-sm", cancelled && "text-pos-slate")}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <button type="button" onClick={() => setDetailId(o.id)} className="text-left text-base leading-snug font-semibold break-words text-pos-link underline-offset-2">
                        {o.customer_name}
                      </button>
                      <p className="mt-0.5 text-[13px] text-pos-slate">{[label, o.taken_by].filter(Boolean).join(" · ")}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={cx("text-lg font-bold", cancelled ? "line-through" : "text-pos-ink")}>
                        <Amount value={formatRD(o.total_cents)} />
                      </p>
                      {o.deposit_cents > 0 && <p className="text-xs text-pos-slate">Abono {formatRD(o.deposit_cents)}</p>}
                    </div>
                  </div>
                  <ul className="flex flex-col gap-1">
                    {o.items.map((it) => (
                      <li key={it.id} className="flex justify-between gap-3">
                        <span className="min-w-0 break-words">
                          <span className="font-semibold tabular-nums">{it.qty}×</span> {it.item_name}
                        </span>
                        <span className="shrink-0 text-pos-slate tabular-nums">{formatRD(it.unit_price_cents)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="grid grid-cols-2 gap-3 text-[13px]">
                    <div>
                      <p className="text-xs text-pos-slate">Entró</p>
                      {formatDateTimeShort(o.created_at)}
                    </div>
                    <div>
                      <p className="text-xs text-pos-slate">Entrega</p>
                      <DeliveryCell order={o} />
                    </div>
                    <div>
                      <p className="mb-1 text-xs text-pos-slate">Pago</p>
                      {paymentControl(o)}
                    </div>
                    <div>
                      <p className="mb-1 text-xs text-pos-slate">Método de pago</p>
                      {methodControl(o)}
                    </div>
                    <div>
                      <p className="mb-1 text-xs text-pos-slate">Estado</p>
                      {stateControl(o)}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full table-fixed border-collapse text-[13px]" style={{ minWidth: columns.total }}>
              <colgroup>
                {COLUMNS.map((c) => (
                  <col key={c.key} style={{ width: columns.widthOf(c) }} />
                ))}
                {/* Toma el espacio que sobra, para que las columnas no se separen. */}
                <col />
              </colgroup>
              <thead>
                <tr className="border-b border-pos-line bg-pos-soft text-left text-xs whitespace-nowrap text-pos-slate">
                  {COLUMNS.map((c) => (
                    <th key={c.key} scope="col" className={cx("relative px-2 py-2.5 font-medium first:pl-3", c.align === "right" && "text-right")}>
                      <span className="block truncate">{c.label}</span>
                      <ColumnResizer
                        label={c.label}
                        width={columns.widthOf(c)}
                        min={c.min}
                        onResize={(w) => columns.setWidth(c, w)}
                        onReset={() => columns.resetColumn(c)}
                      />
                    </th>
                  ))}
                  <td aria-hidden className="p-0" />
                </tr>
              </thead>
              {visible.map((o) => {
                const state = orderState(o.status);
                const items = o.items.length > 0 ? o.items : [null];
                const span = items.length;
                const label = orderLabel(o);
                return (
                  <tbody key={o.id} className={cx("border-b border-pos-line last:border-b-0", state === "cancelled" && "text-pos-slate")}>
                    {items.map((it, i) => (
                      <tr key={it?.id ?? "vacio"} className="align-top">
                        {i === 0 && (
                          <>
                            <td rowSpan={span} className="truncate py-3 pr-2 pl-3 font-semibold tabular-nums text-pos-ink" title={label ?? undefined}>
                              {label ?? <span className="font-normal text-pos-slate">—</span>}
                            </td>
                            <td rowSpan={span} className="px-2 py-3">
                              <button
                                type="button"
                                onClick={() => setDetailId(o.id)}
                                className="max-w-full text-left font-semibold break-words text-pos-link underline-offset-2 hover:underline"
                                title="Ver datos del pedido"
                              >
                                {o.customer_name}
                              </button>
                            </td>
                            <td rowSpan={span} className="px-2 py-3">
                              {formatDateTimeShort(o.created_at)}
                            </td>
                            <td rowSpan={span} className="px-2 py-3">
                              <DeliveryCell order={o} />
                            </td>
                          </>
                        )}
                        <td className={cx("truncate px-2 py-2 text-right font-semibold tabular-nums", i === 0 && "pt-3")}>{it ? it.qty : "—"}</td>
                        <td className={cx("px-2 py-2 break-words", i === 0 && "pt-3")}>{it ? it.item_name : "Sin productos"}</td>
                        <td className={cx("truncate px-2 py-2 text-right tabular-nums", i === 0 && "pt-3")}>{it ? formatRD(it.unit_price_cents) : "—"}</td>
                        {i === 0 && (
                          <>
                            <td rowSpan={span} className="px-2 py-3">
                              {o.taken_by ? <span className="break-words">{o.taken_by}</span> : <span className="text-pos-slate">—</span>}
                            </td>
                            <td rowSpan={span} className="px-2 py-3 text-right tabular-nums">
                              <p className={cx("truncate font-semibold text-pos-ink", state === "cancelled" && "text-pos-slate line-through")}>{formatRD(o.total_cents)}</p>
                              {o.deposit_cents > 0 && <p className="text-xs text-pos-slate">Abono <span className="whitespace-nowrap">{formatRD(o.deposit_cents)}</span></p>}
                            </td>
                            <td rowSpan={span} className="px-2 py-3">
                              {paymentControl(o)}
                            </td>
                            <td rowSpan={span} className="px-2 py-3">
                              {methodControl(o)}
                            </td>
                            <td rowSpan={span} className="px-2 py-3">
                              {stateControl(o)}
                            </td>
                            <td rowSpan={span} aria-hidden className="p-0" />
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                );
              })}
            </table>
          </div>
          </>
        )}
      </Card>

      <NewOrderDialog
        open={creating}
        defaultTakenBy={shift?.opened_by ?? ""}
        hasShift={!!shift}
        onClose={() => setCreating(false)}
        onSaved={async (name, total) => {
          setCreating(false);
          toast.show(`Pedido de ${name} creado · ${formatRD(total)}`);
          setStatus("pending");
          await Promise.all([load(), refreshShift()]);
        }}
      />
      <PayDialog
        order={paying}
        hasShift={!!shift}
        onClose={() => setPaying(null)}
        onDone={async (saleId, receipt) => {
          const o = paying!;
          setPaying(null);
          setIssued(receipt);
          setSoldId(saleId);
          toast.show(`Pago registrado · ${o.customer_name} · ${formatRD(orderBalance(o))}`);
          await Promise.all([load(), refreshShift()]);
        }}
        onStale={load}
      />
      <CancelDialog
        order={cancelling}
        hasShift={!!shift}
        onClose={() => setCancelling(null)}
        onDone={async () => {
          const o = cancelling!;
          setCancelling(null);
          toast.show(`Pedido de ${o.customer_name} cancelado`);
          await Promise.all([load(), refreshShift()]);
        }}
        onStale={load}
      />
      <DetailDialog
        order={detail}
        hasShift={!!shift}
        onClose={() => setDetailId(null)}
        onChanged={async (message) => {
          toast.show(message);
          await Promise.all([load(), refreshShift()]);
        }}
        onStale={load}
      />
      {toast.node}
    </div>
  );
}

/* ---------- Datos del pedido ---------- */

function DetailDialog({
  order: o,
  hasShift,
  onClose,
  onChanged,
  onStale,
}: {
  order: Order | null;
  hasShift: boolean;
  onClose: () => void;
  onChanged: (message: string) => Promise<void>;
  onStale: () => Promise<void>;
}) {
  const [voiding, setVoiding] = useState<OrderDeposit | null>(null);
  const { canManage } = useBusiness();
  if (!o) return <Modal open={false} title="" onClose={onClose}>{null}</Modal>;
  const label = orderLabel(o);
  const rows: [string, string | null][] = [
    ["No. Orden", label],
    ["Teléfono", o.customer_phone],
    ["Tomado por", o.taken_by],
    [
      "Entrega",
      o.fulfillment
        ? FULFILLMENT_LABEL[o.fulfillment] + (o.fulfillment === "delivery" && o.delivery_address ? ` · ${o.delivery_address}` : "")
        : null,
    ],
    ["Fecha de entrega", o.scheduled_for ? formatDateTimeShort(o.scheduled_for) : "Lo antes posible"],
    ["Entró", formatDateTimeShort(o.created_at)],
    ["Entregado", o.delivered_at ? formatDateTimeShort(o.delivered_at) : null],
    [
      "Método de pago",
      o.payment_method
        ? PAYMENT_METHOD_LABEL[o.payment_method] +
          (o.payment_method === "efectivo" && o.cash_tendered_cents ? ` · paga con ${formatRD(o.cash_tendered_cents)}` : "")
        : null,
    ],
    ["Total", formatRD(o.total_cents)],
    ["Falta por cobrar", o.deposit_cents > 0 && orderBalance(o) > 0 ? formatRD(orderBalance(o)) : null],
  ];
  if (voiding) {
    return (
      <VoidDialog
        open
        what={`abono de ${formatRD(voiding.amount_cents)}`}
        onClose={() => setVoiding(null)}
        onConfirm={async (reason) => {
          await api(`/api/orders/${o.id}/deposits/${voiding.id}/void`, { body: { void_reason: reason } });
          setVoiding(null);
          await onChanged("Abono anulado");
        }}
      />
    );
  }
  return (
    <Modal open title={o.customer_name} onClose={onClose}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        {rows
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-pos-slate">{k}</dt>
              <dd className="break-words">{v}</dd>
            </div>
          ))}
      </dl>
      {o.deposits.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-medium text-pos-slate">Abonos</p>
          <ul className="mt-1 divide-y divide-pos-line text-sm">
            {o.deposits.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="font-semibold whitespace-nowrap tabular-nums">{formatRD(d.amount_cents)}</span>
                  <span className="block text-xs text-pos-slate">
                    {formatDateTimeShort(d.created_at)} · {d.method ? PAYMENT_METHOD_LABEL[d.method] : "Anotado antes, no entró en la caja"}
                  </span>
                </span>
                {d.can_void && !o.paid && canManage && (
                  <Button size="sm" variant="ghost" onClick={() => setVoiding(d)}>
                    Anular
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {orderBalance(o) > 0 && <AddDeposit key={o.id} order={o} hasShift={hasShift} onSaved={onChanged} onStale={onStale} />}
      {o.notes && (
        <div className="mt-4">
          <p className="text-xs font-medium text-pos-slate">Notas</p>
          <p className="mt-1 text-sm break-words whitespace-pre-line">{o.notes}</p>
        </div>
      )}
      <div className="mt-5 flex justify-end">
        <Button variant="ghost" onClick={onClose}>
          Cerrar
        </Button>
      </div>
    </Modal>
  );
}

/** Registrar un abono de un pedido que ya existe. */
function AddDeposit({ order, hasShift, onSaved, onStale }: { order: Order; hasShift: boolean; onSaved: (message: string) => Promise<void>; onStale: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [how, setHow] = useState<DepositHow>(CASH_DEPOSIT);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const problem = useDepositProblem();
  if (!open) {
    return (
      <div className="mt-4">
        <Button size="sm" variant="soft" onClick={() => setOpen(true)}>
          <HandCoins aria-hidden /> Registrar abono
        </Button>
      </div>
    );
  }
  return (
    <form
      className="mt-4 flex flex-col gap-3 rounded-2xl border border-pos-edge bg-pos-soft p-3.5"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const cents = parseRdToCents(amount);
        if (!cents) return setError("Escribe un monto válido (máximo 2 decimales).");
        if (cents > orderBalance(order)) return setError(`Solo faltan ${formatRD(orderBalance(order))} por cobrar.`);
        const missing = problem(how);
        if (missing) return setError(missing);
        setBusy(true);
        try {
          await api(`/api/orders/${order.id}/deposits`, { body: { amount_cents: cents, method: how.method, transfer_bank: how.bank || undefined } });
          setOpen(false);
          setAmount("");
          setHow(CASH_DEPOSIT);
          await onSaved(`Abono registrado · ${formatRD(cents)}`);
        } catch (err) {
          setError((err as Error).message);
          if ((err as { status?: number }).status === 409) await onStale();
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Abono recibido">{(id) => <MoneyInput id={id} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />}</Field>
      <DepositMethod label="¿Cómo lo pagó?" value={how} onChange={setHow} />
      <p className="text-xs text-pos-slate">Entra en el turno abierto. Al cobrar el pedido solo se cobra el resto.</p>
      {!hasShift && <NoShift />}
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Volver
        </Button>
        <Button type="submit" variant="primary" disabled={busy || !hasShift}>
          {busy ? "Guardando…" : "Guardar abono"}
        </Button>
      </div>
    </form>
  );
}

function NoShift() {
  return (
    <Alert tone="error">
      No hay turno abierto.{" "}
      <Link href="/flujo-de-caja" className="underline">
        Abre uno en Flujo de caja
      </Link>
      .
    </Alert>
  );
}

/* ---------- Nuevo pedido ---------- */

function NewOrderDialog({
  open,
  defaultTakenBy,
  hasShift,
  onClose,
  onSaved,
}: {
  open: boolean;
  defaultTakenBy: string;
  hasShift: boolean;
  onClose: () => void;
  onSaved: (name: string, total: number) => Promise<void>;
}) {
  const { data, error: catalogError, loading: catalogLoading } = useApi<{ items: CatalogItem[] }>(open ? "/api/catalog?active=1" : null);
  const catalog = data?.items ?? NO_ITEMS;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [when, setWhen] = useState("");
  const [deposit, setDeposit] = useState("");
  const [depositHow, setDepositHow] = useState<DepositHow>(CASH_DEPOSIT);
  const depositProblem = useDepositProblem();
  const [notes, setNotes] = useState("");
  const [takenBy, setTakenBy] = useState("");
  const [search, setSearch] = useState("");
  const [qty, setQty] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName("");
    setPhone("");
    setWhen("");
    setDeposit("");
    setDepositHow(CASH_DEPOSIT);
    setNotes("");
    setTakenBy(defaultTakenBy);
    setSearch("");
    setQty({});
    setError(null);
  }, [open]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((c) => !q || c.name.toLowerCase().includes(q) || c.category_name.toLowerCase().includes(q));
  }, [catalog, search]);
  const lines = catalog.filter((c) => (qty[c.id] ?? 0) > 0);
  const total = lines.reduce((s, c) => s + c.price_cents * qty[c.id], 0);
  const units = lines.reduce((s, c) => s + qty[c.id], 0);

  function setItemQty(id: string, n: number) {
    setQty((prev) => ({ ...prev, [id]: Math.max(0, Math.min(1000, n)) }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("Escribe el nombre del cliente.");
    if (phone.trim() && !/^[0-9+\-\s().]{7,30}$/.test(phone.trim())) return setError("El teléfono no es válido.");
    if (lines.length === 0) return setError("Agrega al menos un producto.");
    let depositCents = 0;
    if (deposit.trim()) {
      const c = parseRdToCents(deposit);
      if (c === null) return setError("El abono no es un monto válido (máximo 2 decimales).");
      if (c > total) return setError("El abono no puede ser mayor que el total.");
      depositCents = c;
      if (c > 0 && !hasShift) return setError("Para recibir un abono abre un turno en Flujo de caja, o crea el pedido sin abono.");
      const missing = c > 0 ? depositProblem(depositHow) : null;
      if (missing) return setError(missing);
    }
    let scheduled: string | null = null;
    if (when) {
      const d = new Date(when);
      if (Number.isNaN(d.getTime())) return setError("La fecha de entrega no es válida.");
      scheduled = d.toISOString();
    }
    setSaving(true);
    try {
      await api("/api/orders", {
        body: {
          channel: "counter",
          customer_name: name.trim(),
          customer_phone: phone.trim() || null,
          scheduled_for: scheduled,
          deposit_cents: depositCents,
          deposit_method: depositCents > 0 ? depositHow.method : undefined,
          deposit_bank: (depositCents > 0 && depositHow.bank) || undefined,
          notes: notes.trim() || null,
          taken_by: takenBy.trim() || null,
          items: lines.map((c) => ({ catalog_item_id: c.id, quantity: qty[c.id] })),
        },
      });
      await onSaved(name.trim(), total);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} title="Nuevo pedido" onClose={onClose} size="lg">
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Cliente">
            {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Nombre o referencia" autoFocus />}
          </Field>
          <Field label="Teléfono (opcional)">
            {(id) => <Input id={id} type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} placeholder="809-000-0000" />}
          </Field>
          <Field label="Entrega (opcional)">
            {(id) => <Input id={id} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />}
          </Field>
          <Field label="Tomado por" hint={defaultTakenBy ? "Por defecto, quien abrió el turno." : undefined}>
            {(id) => <Input id={id} value={takenBy} onChange={(e) => setTakenBy(e.target.value)} maxLength={100} placeholder="Quién recibió el pedido" />}
          </Field>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-medium text-pos-slate">Productos</p>
            <p className="text-xs text-pos-slate tabular-nums">
              {units} {units === 1 ? "artículo" : "artículos"}
            </p>
          </div>
          <Input aria-label="Buscar productos" placeholder="Buscar productos" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="max-h-60 overflow-y-auto rounded-xl border border-pos-edge">
            {catalogError ? (
              <div className="p-3">
                <Alert tone="error">{catalogError}</Alert>
              </div>
            ) : catalogLoading ? (
              <p className="p-4 text-center text-sm text-pos-slate">Cargando productos…</p>
            ) : visible.length === 0 ? (
              <p className="p-4 text-center text-sm text-pos-slate">{catalog.length ? "No hay productos que coincidan." : "No hay productos activos. Créalos en Ajustes."}</p>
            ) : (
              <ul className="divide-y divide-pos-line">
                {visible.map((c) => {
                  const n = qty[c.id] ?? 0;
                  return (
                    <li key={c.id} className={cx("flex items-center gap-3 px-3 py-2", n > 0 && "bg-pos-soft")}>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{c.name}</p>
                        <p className="text-xs text-pos-slate tabular-nums">
                          {c.category_name} · {formatRD(c.price_cents)}
                        </p>
                      </div>
                      <QtyInput value={n} onChange={(v) => setItemQty(c.id, v)} label={c.name} />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Abono recibido (opcional)" hint={hasShift ? "Entra hoy en la caja o el banco. Después solo se cobra el resto." : "Para recibir un abono, abre un turno."}>
            {(id) => <MoneyInput id={id} value={deposit} onChange={(e) => setDeposit(e.target.value)} />}
          </Field>
          <Field label="Nota (opcional)">
            {(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="Dirección, sin cebolla…" />}
          </Field>
        </div>
        {!!parseRdToCents(deposit) && <DepositMethod label="¿Cómo pagó el abono?" value={depositHow} onChange={setDepositHow} />}

        <div className="flex items-center justify-between rounded-2xl bg-pos-soft px-4 py-3">
          <span className="text-sm font-medium text-pos-slate">Total</span>
          <span className="text-2xl font-bold">
            <Amount value={formatRD(total)} />
          </span>
        </div>

        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cerrar
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? "Guardando…" : "Crear pedido"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- Registrar pago ---------- */

function PayDialog({
  order,
  hasShift,
  onClose,
  onDone,
  onStale,
}: {
  order: Order | null;
  hasShift: boolean;
  onClose: () => void;
  onDone: (saleId: string, receipt: IssuedReceipt | null) => Promise<void>;
  onStale: () => Promise<void>;
}) {
  const [method, setMethod] = useState<PaymentMethod>("efectivo");
  const fiscal = useSaleFiscal();
  const [choice, setChoice] = useState(NO_RECEIPT);
  const [bank, setBank] = useState("");
  const { banks, error: banksError } = useBanks();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (order) {
      setMethod(order.payment_method ?? "efectivo");
      setChoice(NO_RECEIPT);
      setBank("");
      setError(null);
    }
  }, [order]);

  if (!order) return <Modal open={false} title="" onClose={onClose}>{null}</Modal>;
  const receipt = effectiveChoice(fiscal.info, choice);
  const balance = orderBalance(order);
  const needsBank = balance > 0 && method === "transferencia" && banks.some((b) => b.is_active);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!hasShift) return setError("No hay turno abierto para registrar el pago.");
    if (needsBank && !bank) return setError("Elige el banco de la transferencia.");
    const missing = receiptProblem(fiscal.info, receipt, order!.total_cents);
    if (missing) return setError(missing);
    setBusy(true);
    try {
      const d = await api<{ sale_id: string; receipt: IssuedReceipt | null }>(`/api/orders/${order!.id}/payment`, {
        body: { method, transfer_bank: needsBank ? bank : undefined, fiscal: fiscal.info ? receiptBody(receipt) : undefined },
      });
      await onDone(d.sale_id, d.receipt);
    } catch (err) {
      setError((err as Error).message);
      if ((err as { status?: number }).status === 409) await onStale();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title={`Pago del pedido de ${order.customer_name}`} onClose={onClose}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <div className="flex items-center justify-between rounded-2xl bg-pos-soft px-4 py-3">
          <span className="text-sm font-medium text-pos-slate">{order.deposit_cents > 0 ? "Falta por cobrar" : "Total del pedido"}</span>
          <span className="text-2xl font-bold">
            <Amount value={formatRD(balance)} />
          </span>
        </div>
        {order.deposit_cents > 0 && (
          <div className="flex flex-col gap-1 text-xs text-pos-slate">
            <p>
              Total {formatRD(order.total_cents)}, menos {formatRD(order.deposit_cents)} de abono ya recibido.
            </p>
            {order.deposits.some((d) => !d.method) && (
              <p>El abono se anotó antes de que Ordina los contara en la caja. Si ese dinero no se recibió, anúlalo en los datos del pedido.</p>
            )}
          </div>
        )}
        {balance > 0 && (
          <Field label={order.deposit_cents > 0 ? "¿Cómo paga el resto?" : "Método de pago"}>
            {() => (
              <Segmented<PaymentMethod>
                label="Método de pago"
                size="sm"
                value={method}
                onChange={setMethod}
                options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABEL[m] }))}
              />
            )}
          </Field>
        )}
        {balance > 0 && method === "transferencia" && <BankPicker banks={banks} value={bank} onChange={setBank} error={banksError} />}
        {fiscal.available && <ReceiptPicker fiscal={fiscal} value={choice} onChange={setChoice} totalCents={order.total_cents} />}
        <p className="text-xs text-pos-slate">
          Se registra una venta pagada en el turno abierto{order.deposit_cents > 0 ? ` por ${formatRD(order.total_cents)}; a la caja de hoy solo entra lo que falta` : ""}. Aparece en Reportes y en el cierre de caja.
          {balance > 0 && method === "tarjeta" ? " Tarjeta no entra a la caja de efectivo: se cuenta con las transferencias." : ""}
        </p>
        {!hasShift && <NoShift />}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Volver
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !hasShift}>
            {busy ? "Guardando…" : "Registrar pago"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- Cancelar ---------- */

function CancelDialog({
  order,
  hasShift,
  onClose,
  onDone,
  onStale,
}: {
  order: Order | null;
  hasShift: boolean;
  onClose: () => void;
  onDone: () => Promise<void>;
  onStale: () => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refund, setRefund] = useState<"yes" | "no" | null>(null);
  const [how, setHow] = useState<DepositHow>(CASH_DEPOSIT);
  const problem = useDepositProblem();
  useEffect(() => {
    if (order) {
      setReason("");
      setRefund(null);
      setHow({ method: order.deposits[0]?.method ?? "efectivo", bank: "" });
      setError(null);
    }
  }, [order]);

  if (!order) return <Modal open={false} title="" onClose={onClose}>{null}</Modal>;

  const hasDeposit = order.deposit_cents > 0;
  return (
    <Modal open title={`Cancelar pedido de ${order.customer_name}`} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (hasDeposit && !refund) return setError("Indica si devolviste el abono.");
          const missing = refund === "yes" ? problem(how) : null;
          if (missing) return setError(missing);
          setBusy(true);
          try {
            await api(`/api/orders/${order.id}/state`, { body: { from: order.status, to: "cancelled", reason: reason.trim() || null, refund: refund === "yes" ? { method: how.method, transfer_bank: how.bank || undefined } : undefined } });
            await onDone();
          } catch (err) {
            setError((err as Error).message);
            if ((err as { status?: number }).status === 409) await onStale();
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-pos-slate">
          No se borra: queda como cancelado en la lista. Total {formatRD(order.total_cents)}.
        </p>
        {hasDeposit && (
          <Field label={`Abono de ${formatRD(order.deposit_cents)}`} hint={refund === "yes" ? "Sale del turno abierto." : refund === "no" ? "El dinero se queda en el negocio y no cuenta como venta." : undefined}>
            {() => (
              <Segmented<"yes" | "no">
                label="¿Devolviste el abono?"
                size="sm"
                value={refund as "yes" | "no"}
                onChange={setRefund}
                options={[
                  { value: "yes", label: "Se devuelve" },
                  { value: "no", label: "No se devuelve" },
                ]}
              />
            )}
          </Field>
        )}
        {refund === "yes" && <DepositMethod label="¿Cómo lo devuelves?" value={how} onChange={setHow} />}
        {refund === "yes" && !hasShift && <NoShift />}
        <Field label="Motivo (opcional)">
          {(id) => <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />}
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Volver
          </Button>
          <Button type="submit" variant="danger" disabled={busy || (refund === "yes" && !hasShift)}>
            {busy ? "Cancelando…" : "Cancelar pedido"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
