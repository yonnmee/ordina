"use client";

import { createContext, useContext, type ReactNode } from "react";
import { setCurrencySymbol } from "@/lib/money";
import type { Channel } from "@/lib/labels";

/** Datos del negocio de la sesión, cargados de la base en el servidor (nada escrito a mano). */
export type BusinessInfo = {
  id: string;
  name: string;
  slug: string;
  currency_symbol: string;
  phone: string | null;
  address: string | null;
};

export type BusinessState = {
  business: BusinessInfo;
  role: "OWNER" | "ADMIN" | "CASHIER";
  /** Canales de venta activos del negocio (siempre incluye "counter"). */
  channels: Channel[];
  receiptFooter: string | null;
  /** Puede cambiar catálogo, ajustes e integraciones. */
  canManage: boolean;
};

const BusinessContext = createContext<BusinessState | null>(null);

export function BusinessProvider({
  business,
  role,
  channels,
  receiptFooter,
  children,
}: {
  business: BusinessInfo;
  role: BusinessState["role"];
  channels: Channel[];
  receiptFooter: string | null;
  children: ReactNode;
}) {
  // Antes de pintar a los hijos: formatRD() usa la moneda de este negocio.
  setCurrencySymbol(business.currency_symbol);
  return (
    <BusinessContext.Provider value={{ business, role, channels, receiptFooter, canManage: role !== "CASHIER" }}>
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusiness(): BusinessState {
  const ctx = useContext(BusinessContext);
  if (!ctx) throw new Error("useBusiness fuera de BusinessProvider");
  return ctx;
}
