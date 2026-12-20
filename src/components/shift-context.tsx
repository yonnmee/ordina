"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/client";
import type { Shift, ShiftTotals } from "@/lib/types";

type ShiftState = {
  shift: Shift | null;
  totals: ShiftTotals | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
};

const ShiftContext = createContext<ShiftState | null>(null);

export function ShiftProvider({ children }: { children: ReactNode }) {
  const [shift, setShift] = useState<Shift | null>(null);
  const [totals, setTotals] = useState<ShiftTotals | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await api<{ shift: Shift | null; totals: ShiftTotals | null }>("/api/shifts/current");
      setShift(data.shift);
      setTotals(data.totals);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return <ShiftContext.Provider value={{ shift, totals, loading, error, refresh }}>{children}</ShiftContext.Provider>;
}

export function useShift(): ShiftState {
  const ctx = useContext(ShiftContext);
  if (!ctx) throw new Error("useShift fuera de ShiftProvider");
  return ctx;
}
