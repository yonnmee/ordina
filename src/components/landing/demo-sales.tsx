"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { formatRD } from "@/lib/money";

/** Montos de los ejemplos: siempre en pesos dominicanos. */
export const rd = (cents: number) => formatRD(cents, "RD$");

type DemoSales = { count: number; cash: number; total: number; add: (total: number, cash: boolean) => void };
const Context = createContext<DemoSales | null>(null);

/** Ventas hechas en la caja de ejemplo. El cierre de ejemplo las suma. No salen de la página ni se guardan. */
export function DemoSalesProvider({ children }: { children: ReactNode }) {
  const [sales, setSales] = useState({ count: 0, cash: 0, total: 0 });
  const add = (total: number, cash: boolean) => setSales((s) => ({ count: s.count + 1, cash: s.cash + (cash ? total : 0), total: s.total + total }));
  return <Context value={{ ...sales, add }}>{children}</Context>;
}

export function useDemoSales() {
  const value = useContext(Context);
  if (!value) throw new Error("useDemoSales necesita <DemoSalesProvider>");
  return value;
}
