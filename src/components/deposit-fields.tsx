"use client";

import { PAYMENT_METHOD_LABEL, PAYMENT_METHODS, type PaymentMethod } from "@/lib/labels";
import { BankPicker, useBanks } from "./banks";
import { Field, Segmented } from "./ui";

export type DepositHow = { method: PaymentMethod; bank: string };
export const CASH_DEPOSIT: DepositHow = { method: "efectivo", bank: "" };

/** Lo que falta para registrar el abono, o null. */
export function useDepositProblem() {
  const { banks } = useBanks();
  return (how: DepositHow) => (how.method === "transferencia" && !how.bank && banks.some((b) => b.is_active) ? "Elige el banco de la transferencia." : null);
}

/** Cómo entra (o sale) el dinero de un abono, con el banco si es transferencia. */
export function DepositMethod({ label, value, onChange }: { label: string; value: DepositHow; onChange: (how: DepositHow) => void }) {
  const { banks, error } = useBanks();
  return (
    <div className="flex flex-col gap-3">
      <Field label={label}>
        {() => (
          <Segmented<PaymentMethod>
            label={label}
            size="sm"
            value={value.method}
            onChange={(method) => onChange({ method, bank: "" })}
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABEL[m] }))}
          />
        )}
      </Field>
      {value.method === "transferencia" && <BankPicker banks={banks} value={value.bank} onChange={(bank) => onChange({ ...value, bank })} error={error} />}
    </div>
  );
}
