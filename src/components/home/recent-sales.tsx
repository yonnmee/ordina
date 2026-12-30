"use client";

import Link from "next/link";
import { SALE_STATUS_LABEL } from "@/lib/labels";
import { formatRD } from "@/lib/money";
import { businessDateToday, formatShortDate, formatTime } from "@/lib/time";
import type { RecentSale } from "@/lib/types";
import { Alert, Badge, Card, CardTitle, cx, Empty } from "../ui";
import { useApi } from "../use-api";

/** La hora; si la venta es de otro día, también la fecha. */
function when(value: string): string {
  const date = businessDateToday(new Date(value));
  return date === businessDateToday() ? formatTime(value) : `${formatShortDate(date)}, ${formatTime(value)}`;
}

const Status = ({ sale }: { sale: RecentSale }) => <Badge tone={sale.status === "paid" ? "ok" : "danger"}>{SALE_STATUS_LABEL[sale.status]}</Badge>;
const Total = ({ sale }: { sale: RecentSale }) => <span className={cx("font-semibold whitespace-nowrap tabular-nums", sale.status === "voided" && "text-pos-slate line-through")}>{formatRD(sale.total_cents)}</span>;

export function RecentSales({ className }: { className?: string }) {
  const { data, error } = useApi<{ sales: RecentSale[] }>("/api/sales/recent");
  const sales = data?.sales.slice(0, 5);
  return (
    <Card className={cx("min-w-0", className)}>
      <CardTitle
        action={
          <Link href="/transacciones" className="-my-2 flex h-11 items-center px-2 text-sm font-semibold text-pos-link hover:text-pos-brand-ink">
            Ver todas
          </Link>
        }
      >
        Últimas ventas
      </CardTitle>
      {!sales ? (
        error ? (
          <div className="p-4">
            <Alert tone="error">No se pudieron cargar las últimas ventas.</Alert>
          </div>
        ) : (
          <Empty>Cargando…</Empty>
        )
      ) : sales.length === 0 ? (
        <Empty>Todavía no hay ventas.</Empty>
      ) : (
        <>
          <ul className="divide-y divide-pos-line sm:hidden">
            {sales.map((s) => (
              <li key={s.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{s.customer_name ?? "Sin nombre"}</p>
                  <p className="text-xs break-words text-pos-slate tabular-nums">
                    {when(s.created_at)}
                    {s.ncf ? ` · ${s.ncf}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Total sale={s} />
                  <Status sale={s} />
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs text-pos-slate">
                  {["Cliente", "Hora", "Comprobante", "Estado"].map((h) => (
                    <th key={h} scope="col" className="px-3 py-2.5 font-semibold first:pl-5">
                      {h}
                    </th>
                  ))}
                  <th scope="col" className="py-2.5 pr-5 pl-3 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pos-line">
                {sales.map((s) => (
                  <tr key={s.id}>
                    <td className="w-full max-w-0 truncate py-3 pr-3 pl-5 font-semibold">{s.customer_name ?? "Sin nombre"}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-pos-slate tabular-nums">{when(s.created_at)}</td>
                    <td className="px-3 py-3 text-pos-slate tabular-nums">{s.ncf ?? "—"}</td>
                    <td className="px-3 py-3">
                      <Status sale={s} />
                    </td>
                    <td className="py-3 pr-5 pl-3 text-right">
                      <Total sale={s} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}
