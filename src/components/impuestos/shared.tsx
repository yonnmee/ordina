"use client";

import { Plus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/client";
import { ISR_RETENTION_TYPES, onlyDigits, PURCHASE_PAYMENT_FORMS, PURCHASE_TYPES } from "@/lib/dgii";
import type { Sequence } from "@/lib/fiscal/ncfService";
import type { CertificateSummary, FiscalProfile } from "@/lib/fiscal/profile";
import type { Indicator } from "@/lib/fiscal/tax";
import { VOID_CODES, type VoidCode } from "@/lib/fiscal/types";
import { formatRD, parseRdToCents } from "@/lib/money";
import { businessDateToday } from "@/lib/time";
import { Alert, Button, cx, Field, Input, Modal, MoneyInput, Select } from "../ui";

/** Lo que devuelve /api/fiscal/profile a un administrador. */
export type FiscalSetup = {
  available: boolean;
  profile: FiscalProfile | null;
  certificate?: CertificateSummary | null;
  sequences?: Sequence[];
  alerts?: string[];
  encryption_ready?: boolean;
};

/** Lo que recibe cada pestaña de IMPUESTOS. */
export type TabProps = {
  profile: FiscalProfile;
  period: string;
  notify: (message: string) => void;
  /** Vuelve a leer la configuración y los avisos. */
  refreshSetup: () => Promise<void>;
};

/** Lee una ruta y la vuelve a leer con reload(). Si la dirección cambia rápido, solo cuenta la última respuesta. */
export function useLoad<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const last = useRef(0);
  const reload = useCallback(async () => {
    const request = ++last.current;
    try {
      const d = await api<T>(url);
      if (request !== last.current) return;
      setData(d);
      setError(null);
    } catch (e) {
      if (request !== last.current) return;
      setData(null);
      setError((e as Error).message);
    }
  }, [url]);
  useEffect(() => {
    setData(null);
    reload();
  }, [reload]);
  return { data, error, reload };
}

export const isoToText = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "—");

/** "" cuenta como cero; un monto mal escrito detiene el formulario. */
export function centsOf(text: string, field: string): number {
  if (!text.trim()) return 0;
  const cents = parseRdToCents(text);
  if (cents === null) throw new Error(`${field}: escribe un monto válido (máximo 2 decimales).`);
  return cents;
}

/** Los últimos 24 meses, del más reciente al más viejo. */
export function monthOptions(today = businessDateToday()): { value: string; label: string }[] {
  const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  return Array.from({ length: 24 }, (_, i) => {
    const date = new Date(Date.UTC(year, month - 1 - i, 1));
    const label = date.toLocaleDateString("es-DO", { month: "long", year: "numeric", timeZone: "UTC" });
    return { value: date.toISOString().slice(0, 7).replace("-", ""), label: label[0].toUpperCase() + label.slice(1) };
  });
}

/** Ventana con formulario: valida y guarda en onSubmit; si lanza un error, lo muestra y no se cierra. */
export function FormDialog({
  title,
  submitLabel,
  danger,
  size,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  submitLabel: string;
  danger?: boolean;
  size?: "md" | "lg";
  onClose: () => void;
  onSubmit: () => Promise<void>;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal open title={title} size={size} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await onSubmit();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {children}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant={danger ? "danger" : "primary"} disabled={busy}>
            {busy ? "Guardando…" : submitLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-pos-brand" />
      <span>{children}</span>
    </label>
  );
}

/** Enlace con forma de botón, para imprimir y descargar archivos. */
export function FileLink({ href, children, disabled, print }: { href: string; children: ReactNode; disabled?: boolean; print?: boolean }) {
  return (
    <a
      href={disabled ? undefined : href}
      aria-disabled={disabled}
      {...(print ? { target: "_blank", rel: "noopener" } : {})}
      className={cx(
        "inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-pos-field bg-pos-card px-4 text-sm font-medium whitespace-nowrap transition-colors sm:h-10 [&_svg]:h-4 [&_svg]:w-4",
        disabled ? "cursor-not-allowed opacity-50" : "hover:border-pos-brand hover:text-pos-brand-ink",
      )}
    >
      {children}
    </a>
  );
}

type Row = { label: ReactNode; strong?: boolean } & ({ value: ReactNode } | { cents: number });
/** Pares nombre y valor: datos de un comprobante o renglones de un reporte. Un monto (`cents`) nunca se parte en dos líneas. */
export function Rows({ rows }: { rows: Row[] }) {
  return (
    <dl className="divide-y divide-pos-line">
      {rows.map((r, i) => (
        <div key={i} className={cx("flex items-baseline justify-between gap-4 py-2 text-sm", r.strong && "font-semibold")}>
          <dt className={cx("min-w-0", !r.strong && "text-pos-slate")}>{r.label}</dt>
          <dd className={cx("text-right tabular-nums", "cents" in r ? "whitespace-nowrap" : "min-w-0 break-words")}>{"cents" in r ? formatRD(r.cents) : r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

type Lookup = { customer: { name: string; customer_type: string; itbis_exempt: boolean } | null; is_valid: boolean };
export type Party = { tax_id: string; name: string };

/** RNC o cédula y nombre. Al completar el número revisa el dígito verificador y busca el nombre entre los clientes guardados. */
export function PartyFields({
  value,
  onChange,
  onLookup,
  required = true,
  who = "del cliente",
}: {
  value: Party;
  onChange: (value: Party) => void;
  onLookup?: (result: Lookup | null) => void;
  required?: boolean;
  who?: string;
}) {
  const [invalid, setInvalid] = useState(false);
  const digits = onlyDigits(value.tax_id);
  // Los avisos llegan después: se lee siempre lo último que se escribió.
  const latest = useRef({ value, onChange, onLookup });
  latest.current = { value, onChange, onLookup };
  // Nombre que puso la búsqueda: si el número cambia, se puede reemplazar; uno escrito a mano, no.
  const filled = useRef("");
  useEffect(() => {
    setInvalid(false);
    latest.current.onLookup?.(null);
    if (digits.length !== 9 && digits.length !== 11) return;
    let active = true;
    api<Lookup>(`/api/fiscal/customers?tax_id=${digits}`)
      .then((d) => {
        if (!active) return;
        setInvalid(!d.is_valid);
        const { value: current, onChange: change, onLookup: found } = latest.current;
        found?.(d);
        if (current.name.trim() && current.name !== filled.current) return;
        filled.current = d.customer?.name ?? "";
        if (current.name !== filled.current) change({ ...current, name: filled.current });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [digits]);
  const optional = required ? "" : " (opcional)";
  return (
    <>
      <Field label={`RNC o cédula ${who}${optional}`} hint={invalid ? <span className="font-medium text-pos-rose-ink">El dígito verificador no cuadra: revisa el número.</span> : undefined}>
        {(id) => (
          <Input id={id} inputMode="numeric" autoComplete="off" value={value.tax_id} onChange={(e) => onChange({ ...value, tax_id: e.target.value })} maxLength={13} aria-invalid={invalid} />
        )}
      </Field>
      <Field label={`Nombre o razón social ${who}${optional}`}>
        {(id) => <Input id={id} autoComplete="off" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} maxLength={150} />}
      </Field>
    </>
  );
}

export const ITBIS_LABEL: Record<Indicator, string> = { 1: "ITBIS 18 %", 2: "ITBIS 16 %", 3: "ITBIS 0 %", 4: "Exento" };
export function ItbisSelect({ value, onChange, id, label }: { value: Indicator; onChange: (value: Indicator) => void; id?: string; label?: string }) {
  return (
    <Select id={id} aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value) as Indicator)}>
      {([1, 2, 3, 4] as const).map((i) => (
        <option key={i} value={i}>
          {ITBIS_LABEL[i]}
        </option>
      ))}
    </Select>
  );
}

export function VoidCodeSelect({ value, onChange, id }: { value: VoidCode; onChange: (value: VoidCode) => void; id?: string }) {
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value as VoidCode)}>
      {/* Object.entries pone primero las claves que parecen números ("10"). */}
      {(Object.keys(VOID_CODES) as VoidCode[]).sort().map((code) => (
        <option key={code} value={code}>
          {code} · {VOID_CODES[code]}
        </option>
      ))}
    </Select>
  );
}

// ---------- Líneas de una factura o compra ----------

export type DraftLine = { key: string; name: string; quantity: string; price: string; is_service: boolean; indicator: Indicator };
export const newLine = (): DraftLine => ({ key: crypto.randomUUID(), name: "", quantity: "1", price: "", is_service: false, indicator: 1 });

/** Convierte las líneas escritas en lo que espera el servidor. */
export function readLines(lines: DraftLine[]) {
  return lines.map((l, i) => {
    const where = `Línea ${i + 1}`;
    if (!l.name.trim()) throw new Error(`${where}: escribe la descripción.`);
    const quantity = Number(l.quantity.replace(",", "."));
    if (!(quantity > 0)) throw new Error(`${where}: escribe la cantidad.`);
    const cents = centsOf(l.price, where);
    if (cents <= 0) throw new Error(`${where}: escribe el precio.`);
    return { item_name: l.name.trim(), is_service: l.is_service, billing_indicator: l.indicator, quantity, unit_price_cents: cents };
  });
}

export function LinesEditor({ lines, onChange, priceLabel, withItbis = true }: { lines: DraftLine[]; onChange: (lines: DraftLine[]) => void; priceLabel: string; withItbis?: boolean }) {
  const set = (key: string, change: Partial<DraftLine>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...change } : l)));
  return (
    <div className="flex flex-col gap-3">
      {lines.map((l, i) => (
        <fieldset key={l.key} className="flex flex-col gap-3 rounded-2xl border border-pos-edge p-3">
          <legend className="sr-only">Línea {i + 1}</legend>
          <div className="flex items-center gap-2">
            <Input aria-label={`Descripción de la línea ${i + 1}`} placeholder="Descripción" value={l.name} onChange={(e) => set(l.key, { name: e.target.value })} maxLength={150} />
            {lines.length > 1 && (
              <button type="button" aria-label={`Quitar la línea ${i + 1}`} onClick={() => onChange(lines.filter((x) => x.key !== l.key))} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-pos-slate hover:bg-pos-fill hover:text-pos-ink">
                <X aria-hidden className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className={cx("grid grid-cols-2 gap-3", withItbis && "sm:grid-cols-[5.5rem_minmax(0,1fr)_minmax(0,1fr)]")}>
            <Field label="Cantidad">{(id) => <Input id={id} inputMode="decimal" value={l.quantity} onChange={(e) => set(l.key, { quantity: e.target.value })} maxLength={12} />}</Field>
            <Field label={priceLabel}>{(id) => <MoneyInput id={id} value={l.price} onChange={(e) => set(l.key, { price: e.target.value })} />}</Field>
            {withItbis && (
              <div className="max-sm:col-span-2">
                <Field label="ITBIS">{(id) => <ItbisSelect id={id} value={l.indicator} onChange={(indicator) => set(l.key, { indicator })} />}</Field>
              </div>
            )}
          </div>
          <Check checked={l.is_service} onChange={(is_service) => set(l.key, { is_service })}>
            Es un servicio
          </Check>
        </fieldset>
      ))}
      <Button type="button" variant="soft" size="sm" className="self-start" onClick={() => onChange([...lines, newLine()])} disabled={lines.length >= 100}>
        <Plus aria-hidden /> Agregar línea
      </Button>
    </div>
  );
}

// ---------- Clasificación de una compra (606) ----------

export type ClassificationDraft = {
  purchase_type: string;
  payment_form: string;
  payment_date: string;
  itbis_withheld: string;
  isr_withheld: string;
  isr_retention_type: string;
  itbis_to_cost: string;
  itbis_proportional: string;
};
export const newClassification = (): ClassificationDraft => ({
  purchase_type: "9",
  payment_form: "1",
  payment_date: businessDateToday(),
  itbis_withheld: "",
  isr_withheld: "",
  isr_retention_type: "",
  itbis_to_cost: "",
  itbis_proportional: "",
});

export const readClassification = (c: ClassificationDraft) => ({
  purchase_type: Number(c.purchase_type),
  payment_form: Number(c.payment_form),
  payment_date: c.payment_date || null,
  isr_retention_type: c.isr_retention_type ? Number(c.isr_retention_type) : null,
  itbis_withheld_cents: centsOf(c.itbis_withheld, "ITBIS retenido"),
  isr_withheld_cents: centsOf(c.isr_withheld, "ISR retenido"),
  itbis_to_cost_cents: centsOf(c.itbis_to_cost, "ITBIS al costo"),
  itbis_proportional_cents: centsOf(c.itbis_proportional, "ITBIS proporcional"),
});

export const options = (catalog: Record<string | number, string>) =>
  Object.entries(catalog).map(([value, label]) => (
    <option key={value} value={value}>
      {value} · {label}
    </option>
  ));

export function ClassificationFields({ value, onChange, withholdings = true }: { value: ClassificationDraft; onChange: (value: ClassificationDraft) => void; withholdings?: boolean }) {
  const set = (change: Partial<ClassificationDraft>) => onChange({ ...value, ...change });
  const money = (label: string, key: "itbis_withheld" | "isr_withheld" | "itbis_to_cost" | "itbis_proportional") => (
    <Field label={label}>{(id) => <MoneyInput id={id} value={value[key]} onChange={(e) => set({ [key]: e.target.value })} />}</Field>
  );
  return (
    <>
      <Field label="Tipo de compra o gasto">
        {(id) => (
          <Select id={id} value={value.purchase_type} onChange={(e) => set({ purchase_type: e.target.value })}>
            {options(PURCHASE_TYPES)}
          </Select>
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Forma de pago">
          {(id) => (
            <Select id={id} value={value.payment_form} onChange={(e) => set({ payment_form: e.target.value, payment_date: e.target.value === "4" ? "" : value.payment_date || businessDateToday() })}>
              {options(PURCHASE_PAYMENT_FORMS)}
            </Select>
          )}
        </Field>
        <Field label="Fecha de pago">{(id) => <Input id={id} type="date" value={value.payment_date} onChange={(e) => set({ payment_date: e.target.value })} />}</Field>
      </div>
      {withholdings && (
        <details className="rounded-2xl border border-pos-edge px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium">Retenciones e ITBIS especial</summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {money("ITBIS retenido", "itbis_withheld")}
            {money("ISR retenido", "isr_withheld")}
            <div className="sm:col-span-2">
              <IsrTypeField value={value.isr_retention_type} onChange={(isr_retention_type) => set({ isr_retention_type })} />
            </div>
            {money("ITBIS llevado al costo", "itbis_to_cost")}
            {money("ITBIS sujeto a proporcionalidad", "itbis_proportional")}
          </div>
        </details>
      )}
    </>
  );
}

export function IsrTypeField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field label="Tipo de retención de ISR">
      {(id) => (
        <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Sin retención</option>
          {options(ISR_RETENTION_TYPES)}
        </Select>
      )}
    </Field>
  );
}

