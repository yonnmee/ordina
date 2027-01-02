"use client";

import { Globe, HandCoins, MessageCircle, Receipt, ShoppingBag, type LucideIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/client";
import { CHANNEL_LABEL, formatOrderNumber, PAYMENT_METHOD_LABEL, PAYMENT_SOURCE_LABEL, type Channel } from "@/lib/labels";
import { formatRD } from "@/lib/money";
import { businessDateToday, formatShortDate, formatTime } from "@/lib/time";
import type { DepositMovement, Expense, Sale, Shift } from "@/lib/types";
import { BusinessTabs } from "./business-tabs";
import { useRefresh } from "./use-api";
import { ReportesTabs } from "./reportes-tabs";
import { ReceiptButton } from "./sale-receipt";
import { Alert, Badge, Button, Card, cx, Empty, SearchInput } from "./ui";

type Transaction = {
  id: string;
  kind: "income" | "expense";
  at: string;
  title: string;
  category: string;
  method: string;
  note: string | null;
  cents: number;
  voided: boolean;
  icon: LucideIcon;
  /** Venta con recibo. */
  saleId?: string;
};
type Filter = "all" | "income" | "expense";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "income", label: "Ingresos" },
  { value: "expense", label: "Gastos" },
];
const CHANNEL_ICON: Record<Channel, LucideIcon> = { counter: ShoppingBag, whatsapp: MessageCircle, app: Globe };
/** Turnos que se leen de una vez. */
const PAGE = 7;

function fromSale(s: Sale): Transaction {
  // Aquí va el dinero que entró ese día: el abono de un pedido tiene su propia línea en la fecha en que se recibió.
  const prepaid = s.prepaid_cash_cents + s.prepaid_transfer_cents;
  const cash = s.cash_cents - s.prepaid_cash_cents;
  const transfer = s.transfer_cents - s.prepaid_transfer_cents;
  return {
    id: s.id,
    kind: "income",
    at: s.created_at,
    title: s.items.map((i) => `${i.quantity}× ${i.item_name}`).join(", ") || "Venta",
    category: `Venta · ${CHANNEL_LABEL[s.channel]}${s.customer_name ? ` · ${s.customer_name}` : ""}`,
    method: cash > 0 && transfer > 0 ? "Mixto" : transfer > 0 ? "Transferencia" : cash > 0 ? "Efectivo" : "Abono",
    note: prepaid > 0 ? [`Total ${formatRD(s.total_cents)}, con abono de ${formatRD(prepaid)}`, s.note].filter(Boolean).join(" · ") : s.note,
    cents: s.total_cents - prepaid,
    saleId: s.id,
    voided: s.status === "voided",
    icon: CHANNEL_ICON[s.channel],
  };
}

function fromDeposit(d: DepositMovement): Transaction {
  const refund = d.kind === "refund";
  return {
    id: d.id,
    kind: refund ? "expense" : "income",
    at: d.created_at,
    title: `${refund ? "Devolución de abono" : "Abono"} · ${d.customer_name}`,
    category: d.order_number === null ? "Pedido" : `Pedido ${formatOrderNumber(d.order_number)}`,
    method: d.method ? PAYMENT_METHOD_LABEL[d.method] : "—",
    note: null,
    cents: d.amount_cents,
    voided: d.voided,
    icon: HandCoins,
  };
}

function fromExpense(e: Expense): Transaction {
  return {
    id: e.id,
    kind: "expense",
    at: e.created_at,
    title: e.description,
    category: e.category_name,
    method: PAYMENT_SOURCE_LABEL[e.payment_source],
    note: null,
    cents: e.amount_cents,
    voided: e.status === "voided",
    icon: Receipt,
  };
}

/** "12 FEB" */
function dayLabel(date: string): string {
  return formatShortDate(date).replace(/\./g, "").toUpperCase();
}

/** Lo último que se mostró, para abrir la sección al instante mientras se vuelve a leer. Se borra al recargar la página. */
let last: { transactions: Transaction[]; pending: Shift[]; loaded: number } | null = null;

export function TransaccionesView() {
  const query = useSearchParams().get("q") ?? "";
  const [search, setSearch] = useState(query);
  useEffect(() => setSearch(query), [query]);
  const [filter, setFilter] = useState<Filter>("all");
  const [transactions, setTransactions] = useState<Transaction[]>(() => last?.transactions ?? []);
  const [pending, setPending] = useState<Shift[]>(() => last?.pending ?? []); // turnos que faltan por leer
  const [loaded, setLoaded] = useState(() => last?.loaded ?? 0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMore = useCallback(async (shifts: Shift[], { restart = false } = {}) => {
    setLoading(true);
    try {
      const page = shifts.slice(0, PAGE);
      const lists = await Promise.all(
        page.map(async (s) => {
          const [a, b] = await Promise.all([
            api<{ sales: Sale[]; deposits: DepositMovement[] }>(`/api/sales?shift_id=${s.id}`),
            api<{ expenses: Expense[] }>(`/api/expenses?shift_id=${s.id}`),
          ]);
          return [...a.sales.map(fromSale), ...a.deposits.map(fromDeposit), ...b.expenses.map(fromExpense)];
        }),
      );
      const sorted = (list: Transaction[]) => list.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
      if (restart) last = { transactions: sorted(lists.flat()), pending: shifts.slice(PAGE), loaded: page.length };
      setTransactions((prev) => sorted([...(restart ? [] : prev), ...lists.flat()]));
      setPending(shifts.slice(PAGE));
      setLoaded((n) => (restart ? 0 : n) + page.length);
      setError(null);
    } catch (e) {
      if (!restart) setPending(shifts);
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  const start = useCallback(async () => {
    setLoading(true);
    try {
      await loadMore((await api<{ shifts: Shift[] }>("/api/shifts")).shifts, { restart: true });
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }, [loadMore]);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start();
  }, [start]);
  useRefresh(start);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter(
      (t) => (filter === "all" || t.kind === filter) && (!q || `${t.title} ${t.category} ${t.method} ${t.note ?? ""}`.toLowerCase().includes(q)),
    );
  }, [transactions, search, filter]);
  const days = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const t of visible) {
      const day = businessDateToday(new Date(t.at));
      map.set(day, [...(map.get(day) ?? []), t]);
    }
    return [...map.entries()];
  }, [visible]);
  const sum = (kind: Transaction["kind"]) => transactions.filter((t) => t.kind === kind && !t.voided).reduce((s, t) => s + t.cents, 0);
  const ready = loaded > 0 || (!loading && !error);

  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <BusinessTabs income={ready ? sum("income") : null} expenses={ready ? sum("expense") : null} />
      <ReportesTabs />

      <div className="-mx-4 flex flex-col gap-3 sm:-mx-6 md:mx-0 md:flex-row md:items-center">
        <div role="radiogroup" aria-label="Filtrar transacciones" className="mx-4 flex rounded-full border border-pos-edge bg-pos-card p-1 shadow-card sm:mx-6 md:mx-0 md:w-80">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={cx("h-10 flex-1 rounded-full text-sm font-semibold transition-colors md:h-9", filter === f.value ? "bg-pos-brand text-white shadow-[0_1px_4px_rgb(8_102_232/0.3)]" : "text-pos-slate hover:text-pos-brand-ink")}
            >
              {f.label}
            </button>
          ))}
        </div>
        <SearchInput label="Buscar transacciones" className="mx-4 sm:mx-6 md:mx-0" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {error && (
        <Alert tone="error">
          {error}{" "}
          {loaded === 0 && (
            <button type="button" onClick={start} className="underline">
              Reintentar
            </button>
          )}
        </Alert>
      )}

      {days.length > 0 ? (
        <Card className="-mx-4 min-w-0 overflow-hidden rounded-none border-x-0 sm:-mx-6 md:mx-0 md:rounded-card md:border-x">
          <div aria-hidden className="hidden grid-cols-[2.25rem_minmax(0,2fr)_minmax(0,1fr)_8rem_8rem] gap-4 bg-pos-soft px-5 py-3 text-xs font-semibold text-pos-slate lg:grid">
            <span />
            <span>Descripción</span>
            <span>Categoría</span>
            <span>Método</span>
            <span className="text-right">Monto</span>
          </div>
          {days.map(([day, list]) => (
            <section key={day} aria-label={dayLabel(day)}>
              <h2 className="border-y border-pos-line bg-pos-fill/60 px-4 py-2 text-xs font-semibold tracking-[0.06em] text-pos-slate sm:px-6 lg:px-5">{dayLabel(day)}</h2>
              <ul className="divide-y divide-pos-line">
                {list.map((t) => (
                  <Row key={t.id} t={t} />
                ))}
              </ul>
            </section>
          ))}
        </Card>
      ) : (
        !error && (
          <Card>
            <Empty>{loading ? "Cargando transacciones…" : transactions.length ? "Ninguna transacción coincide con el filtro." : "Todavía no hay transacciones."}</Empty>
          </Card>
        )
      )}

      {loaded > 0 && (
        <div className="flex flex-col items-center gap-2 text-center">
          <p className="text-xs text-pos-slate">
            {loaded === 1 ? "Último turno" : `Últimos ${loaded} turnos`}. Las anuladas no cuentan en los totales.
          </p>
          {pending.length > 0 && (
            <Button disabled={loading} onClick={() => loadMore(pending)}>
              {loading ? "Cargando…" : "Ver turnos anteriores"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function Row({ t }: { t: Transaction }) {
  const income = t.kind === "income";
  const Icon = t.icon;
  return (
    <li className="flex items-center gap-3 px-4 py-3.5 text-sm transition-colors hover:bg-pos-hover sm:px-6 lg:grid lg:grid-cols-[2.25rem_minmax(0,2fr)_minmax(0,1fr)_8rem_8rem] lg:gap-4 lg:px-5">
      <span aria-hidden className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", income ? "bg-pos-brand-soft text-pos-link" : "bg-pos-expense-soft text-pos-expense", t.voided && "opacity-40")}>
        <Icon className="h-[18px] w-[18px]" strokeWidth={1.9} />
      </span>
      <div className={cx("min-w-0 flex-1", t.voided && "text-pos-slate")}>
        <p className="truncate font-semibold" title={t.title}>
          {t.title}
        </p>
        <p className="truncate text-xs text-pos-slate">
          {formatTime(t.at)}
          <span className="lg:hidden">
            {" "}
            · {t.category} · {t.method}
          </span>
          {t.note && <span className="hidden lg:inline"> · {t.note}</span>}
        </p>
        {t.saleId && <ReceiptButton saleId={t.saleId} />}
      </div>
      <span className="hidden min-w-0 lg:block">
        <Badge tone={income ? "brand" : "neutral"}>
          <span className="truncate">{t.category}</span>
        </Badge>
      </span>
      <span className="hidden text-pos-slate lg:block">{t.method}</span>
      <span className="flex shrink-0 flex-col items-end gap-0.5">
        <span className={cx("font-semibold whitespace-nowrap tabular-nums", t.voided ? "text-pos-slate line-through" : income ? "text-pos-ok-ink" : "text-pos-rose-ink")}>
          {income ? "+" : "−"}
          {formatRD(t.cents)}
        </span>
        {t.voided && <Badge tone="danger">{income ? "Anulada" : "Anulado"}</Badge>}
      </span>
    </li>
  );
}
