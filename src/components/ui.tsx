"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { getCurrencySymbol } from "@/lib/money";

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx("rounded-2xl border border-pos-line bg-pos-card shadow-[0_1px_3px_rgba(15,23,42,0.03)]", className)} {...rest}>
      {children}
    </div>
  );
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pos-line px-5 py-3.5">
      <h2 className="text-xs font-semibold tracking-[0.08em] text-pos-ink uppercase">{children}</h2>
      {action}
    </div>
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "dark" | "ghost" | "outline";
  size?: "sm" | "md" | "lg";
};

export function Button({ variant = "outline", size = "md", className, ...rest }: ButtonProps) {
  return (
    <button
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" && "h-8 px-3 text-xs",
        size === "md" && "h-10 px-4 text-sm",
        size === "lg" && "h-12 px-5 text-base",
        variant === "primary" && "bg-linear-to-r from-[#0A78D1] to-pos-blue font-semibold text-white shadow-sm shadow-pos-blue/30 hover:brightness-110",
        variant === "dark" && "bg-pos-header text-white hover:bg-pos-slate",
        variant === "outline" && "border border-pos-line-inner bg-pos-soft text-pos-ink hover:border-pos-blue hover:bg-pos-bg",
        variant === "ghost" && "text-pos-slate hover:bg-pos-bg hover:text-pos-ink",
        className,
      )}
      {...rest}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-medium text-pos-slate">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-xs text-pos-slate">{hint}</p>}
    </div>
  );
}

export const inputClass =
  "h-10 w-full rounded-xl border border-pos-line-inner bg-pos-soft px-3 text-sm text-pos-ink placeholder:text-pos-slate/75 focus:border-pos-blue focus:outline-none focus:ring-2 focus:ring-pos-blue/20 shadow-[0_1px_2px_rgba(15,23,42,0.04)]";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputClass, props.className)} />;
}

/** Campo de dinero en la moneda del negocio: se escribe como texto y se convierte a centavos con parseRdToCents. */
export function MoneyInput(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-medium text-pos-slate">
        {getCurrencySymbol()}
      </span>
      <input
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        {...props}
        className={cx(inputClass, getCurrencySymbol().length > 3 ? "pl-14" : "pl-11", "tabular-nums", props.className)}
      />
    </div>
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(inputClass, "pr-8", props.className)} />;
}

export function Textarea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      rows={2}
      {...props}
      className={cx(inputClass, "h-auto resize-none py-2", props.className)}
    />
  );
}

/**
 * Cantidad con botones − / + y una caja para escribir el número directamente.
 * Mientras se escribe se guarda el texto; al salir de la caja se corrige al rango [min, max].
 */
export function QtyInput({
  value,
  onChange,
  min = 0,
  max = 1000,
  label,
  size = "md",
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  label: string;
  size?: "sm" | "md";
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const box = size === "sm" ? "h-8 w-8" : "h-9 w-9";
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={`Restar uno: ${label}`}
        disabled={value <= min}
        onClick={() => onChange(clamp(value - 1))}
        className={cx(box, "shrink-0 rounded-lg border border-pos-line text-base leading-none text-pos-ink transition-colors hover:border-pos-blue disabled:opacity-40")}
      >
        −
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        aria-label={`Cantidad: ${label}`}
        value={draft ?? String(value)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const digits = e.target.value.replace(/[^0-9]/g, "").slice(0, 4);
          setDraft(digits);
          if (digits !== "") onChange(clamp(Number(digits)));
        }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            (e.target as HTMLInputElement).blur();
          }
        }}
        className={cx(
          size === "sm" ? "h-8 w-12" : "h-9 w-14",
          "rounded-lg border border-pos-line-inner bg-pos-soft text-center text-sm font-semibold text-pos-ink tabular-nums focus:border-pos-blue focus:ring-2 focus:ring-pos-blue/20 focus:outline-none shadow-[0_1px_2px_rgba(15,23,42,0.04)]",
        )}
      />
      <button
        type="button"
        aria-label={`Sumar uno: ${label}`}
        disabled={value >= max}
        onClick={() => onChange(clamp(value + 1))}
        className={cx(box, "shrink-0 rounded-lg border border-pos-header bg-pos-ice text-base leading-none font-semibold text-pos-ink transition-colors hover:bg-pos-ice/80 disabled:opacity-40")}
      >
        +
      </button>
    </div>
  );
}

/** Control segmentado (Caja | Transferencia, Mostrador | WhatsApp, etc.). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  size = "md",
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl border border-pos-line-inner bg-pos-soft p-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cx(
              "flex-1 rounded-lg px-2 font-medium whitespace-nowrap transition-colors sm:px-3",
              size === "md" ? "h-8 text-sm" : "h-7 text-xs",
              active ? "bg-pos-header text-white" : "text-pos-slate hover:text-pos-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export type KpiTone = "blue" | "cyan" | "green" | "amber" | "rose";
const KPI_TONE: Record<KpiTone, { card: string; icon: string }> = {
  blue: { card: "border-l-4 border-l-pos-blue", icon: "bg-pos-blue-soft text-pos-blue" },
  cyan: { card: "border-l-4 border-l-pos-cyan", icon: "bg-pos-cyan-soft text-pos-cyan-ink" },
  green: { card: "border-l-4 border-l-pos-green", icon: "bg-pos-green-soft text-pos-green-ink" },
  amber: { card: "border-l-4 border-l-pos-amber", icon: "bg-pos-amber-soft text-pos-amber-ink" },
  rose: { card: "border-l-4 border-l-pos-rose", icon: "bg-pos-rose-soft text-pos-rose" },
};

/** `icon` es el trazo (path) de un icono de 24×24. */
export function Kpi({ label, value, sub, tone, icon }: { label: string; value: string; sub?: string; tone?: KpiTone; icon?: string }) {
  return (
    <Card className={cx("print-card relative px-5 py-4", tone && KPI_TONE[tone].card)}>
      {tone && icon && (
        <span aria-hidden className={cx("absolute top-4 right-4 flex h-9 w-9 items-center justify-center rounded-full", KPI_TONE[tone].icon)}>
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d={icon} />
          </svg>
        </span>
      )}
      <p className={cx("text-xs font-medium text-pos-slate", icon && "pr-10")}>{label}</p>
      <p className="mt-1.5 text-2xl font-semibold tracking-tight text-pos-ink tabular-nums">{value}</p>
      {sub && <p className="mt-1 text-xs text-pos-slate">{sub}</p>}
    </Card>
  );
}

export function Badge({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium",
        muted ? "border border-pos-line text-pos-slate line-through decoration-pos-slate/60" : "bg-pos-bg text-pos-slate",
      )}
    >
      {children}
    </span>
  );
}

export function Alert({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "error" }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx(
        "rounded-xl px-3 py-2 text-sm",
        tone === "error" ? "border border-pos-rose/40 bg-pos-rose-soft font-medium text-pos-rose-ink" : "bg-pos-soft text-pos-slate",
      )}
    >
      {tone === "error" && <span aria-hidden>⚠ </span>}
      {children}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-5 py-10 text-center text-sm text-pos-slate">{children}</p>;
}

/** Estado vacío con una acción clara: dice qué falta y cómo seguir. */
export function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-pos-line-inner bg-pos-soft px-6 py-10 text-center">
      <span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-full bg-pos-blue-soft text-pos-blue-ink">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3 4 7v10l8 4 8-4V7l-8-4ZM4 7l8 4 8-4M12 11v10" />
        </svg>
      </span>
      <div className="flex flex-col gap-1">
        <p className="text-base font-semibold text-pos-ink">{title}</p>
        <p className="max-w-sm text-sm text-pos-slate">{text}</p>
      </div>
      {action}
    </div>
  );
}

/** Ventana modal sencilla (anular, producto libre). */
export function Modal({
  open,
  title,
  onClose,
  children,
  size = "md",
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  size?: "md" | "lg";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      // Solo los eventos de esta ventana (no de una ventana abierta dentro de ella).
      onClose={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onCancel={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={cx("m-auto max-h-[92dvh] rounded-2xl border border-pos-line bg-pos-card p-0 text-pos-ink backdrop:bg-pos-header/50 overflow-y-auto", size === "lg" ? "w-[min(94vw,720px)]" : "w-[min(92vw,420px)]")}
    >
      {open && (
        <div className="p-5">
          <h3 className="mb-4 text-base font-semibold">{title}</h3>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** Pide el motivo de anulación (void_reason obligatorio). */
export function VoidDialog({
  open,
  what,
  onClose,
  onConfirm,
}: {
  open: boolean;
  what: string;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setReason("");
      setError(null);
    }
  }, [open]);
  return (
    <Modal open={open} title={`Anular ${what}`} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!reason.trim()) {
            setError("Escribe el motivo de la anulación.");
            return;
          }
          setBusy(true);
          setError(null);
          try {
            await onConfirm(reason.trim());
            onClose();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="text-sm text-pos-slate">No se borra: queda marcada como anulada y sale de los totales.</p>
        <Field label="Motivo (obligatorio)">
          {(id) => <Textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} autoFocus />}
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="dark" disabled={busy}>
            {busy ? "Anulando…" : "Anular"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function useToast() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 2600);
    return () => clearTimeout(t);
  }, [message]);
  const node = message ? (
    <div
      role="status"
      className="no-print fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-pos-header px-4 py-2.5 text-sm text-white shadow-lg"
    >
      {message}
    </div>
  ) : null;
  return { show: setMessage, node };
}
