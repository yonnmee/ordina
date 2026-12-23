"use client";

import { Minus, Plus, Search, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx("rounded-card border border-pos-line bg-pos-card shadow-card", className)} {...rest}>
      {children}
    </div>
  );
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-5 pt-5 pb-1">
      <h2 className="text-[17px] font-semibold tracking-tight text-pos-ink">{children}</h2>
      {action}
    </div>
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "soft" | "danger" | "ghost" | "outline";
  size?: "sm" | "md" | "lg";
};

export function Button({ variant = "outline", size = "md", className, ...rest }: ButtonProps) {
  return (
    <button
      className={cx(
        "inline-flex items-center justify-center gap-1.5 rounded-xl font-medium whitespace-nowrap transition-colors [&_svg]:h-[1.15em] [&_svg]:w-[1.15em] [&_svg]:shrink-0 disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" && "h-9 px-3 text-[13px]",
        size === "md" && "h-11 px-4 text-sm",
        size === "lg" && "h-13 rounded-2xl px-5 text-base",
        variant === "primary" && "bg-pos-ink font-semibold text-white hover:bg-pos-ink-hover",
        variant === "soft" && "bg-pos-fill text-pos-ink hover:bg-pos-line",
        variant === "danger" && "bg-pos-rose font-semibold text-white hover:bg-pos-rose-ink",
        variant === "outline" && "border border-pos-line bg-pos-card text-pos-ink hover:border-pos-slate/50",
        variant === "ghost" && "text-pos-slate hover:bg-pos-fill hover:text-pos-ink",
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

// 16 px en móvil: con letra más pequeña, el iPhone acerca la página al escribir.
export const inputClass =
  "h-11 w-full rounded-xl border border-pos-line bg-pos-card px-3.5 text-base text-pos-ink placeholder:text-pos-slate/80 focus:border-pos-ink focus:outline-none focus:ring-3 focus:ring-pos-ink/10 disabled:bg-pos-fill sm:text-sm";

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(inputClass, props.className)} />;
}

export function SearchInput({ label, className, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <div className={cx("relative flex-1", className)}>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 h-[18px] w-[18px] -translate-y-1/2 text-pos-slate" strokeWidth={1.8} />
      <Input aria-label={label} placeholder={label} {...rest} className="pl-10" />
    </div>
  );
}

/** Campo de dinero en RD$: se escribe como texto y se convierte a centavos con parseRdToCents. */
export function MoneyInput(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm font-medium text-pos-slate">
        RD$
      </span>
      <input
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        {...props}
        className={cx(inputClass, "pl-13 tabular-nums", props.className)}
      />
    </div>
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(inputClass, "select-field", props.className)} />;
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
  const box = size === "sm" ? "h-9 w-9" : "h-10 w-10";
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={`Restar uno: ${label}`}
        disabled={value <= min}
        onClick={() => onChange(clamp(value - 1))}
        className={cx(box, "flex shrink-0 items-center justify-center rounded-full bg-pos-fill text-pos-ink transition-colors hover:bg-pos-line disabled:opacity-40")}
      >
        <Minus aria-hidden className="h-4 w-4" />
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
          size === "sm" ? "h-9 w-12" : "h-10 w-14",
          "rounded-lg border border-transparent bg-transparent text-center text-base font-semibold text-pos-ink tabular-nums focus:border-pos-ink focus:ring-2 focus:ring-pos-ink/10 focus:outline-none",
        )}
      />
      <button
        type="button"
        aria-label={`Sumar uno: ${label}`}
        disabled={value >= max}
        onClick={() => onChange(clamp(value + 1))}
        className={cx(box, "flex shrink-0 items-center justify-center rounded-full bg-pos-ink text-white transition-colors hover:bg-pos-ink-hover disabled:opacity-40")}
      >
        <Plus aria-hidden className="h-4 w-4" />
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
    <div role="radiogroup" aria-label={label} className="flex rounded-xl bg-pos-fill p-1">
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
              "flex-1 rounded-[9px] px-1.5 font-medium whitespace-nowrap transition-colors sm:px-3",
              size === "md" ? "h-9 text-[13px] sm:text-sm" : "h-8 text-xs",
              active ? "bg-pos-card font-semibold text-pos-ink shadow-[0_1px_3px_rgb(17_24_39/0.12)]" : "text-pos-ink/70 hover:text-pos-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Monto grande: el "RD$" va más pequeño para que destaque la cifra. */
export function Amount({ value, className }: { value: string; className?: string }) {
  const match = /^(−?)RD\$ (.+)$/.exec(value);
  return (
    <span className={cx("whitespace-nowrap tabular-nums", className)}>
      {match ? (
        <>
          {match[1]}
          <span className="text-[0.62em] font-medium tracking-normal text-pos-slate">RD$ </span>
          {match[2]}
        </>
      ) : (
        value
      )}
    </span>
  );
}

/** green = ingresos, rose = gastos, amber = dinero que queda; lo demás, neutral. */
export type KpiTone = "neutral" | "green" | "rose" | "amber";
const KPI_TONE: Record<KpiTone, { icon: string; value: string }> = {
  neutral: { icon: "bg-pos-fill text-pos-ink", value: "text-pos-ink" },
  green: { icon: "bg-pos-green-soft text-pos-green", value: "text-pos-green" },
  rose: { icon: "bg-pos-rose-soft text-pos-rose", value: "text-pos-rose" },
  amber: { icon: "bg-pos-amber-soft text-pos-amber-ink", value: "text-pos-ink" },
};

export function Kpi({ label, value, sub, tone = "neutral", icon: Icon }: { label: string; value: string; sub?: string; tone?: KpiTone; icon: LucideIcon }) {
  return (
    <Card className="print-card grid min-w-0 grid-cols-[auto_minmax(0,1fr)] content-start items-center gap-x-3.5 p-4 sm:gap-x-2.5 sm:p-5">
      {/* En móvil el icono va al lado del monto, para que la tarjeta sea más baja. */}
      <span aria-hidden className={cx("row-span-3 flex h-11 w-11 items-center justify-center rounded-full sm:row-span-1 sm:h-9 sm:w-9", KPI_TONE[tone].icon)}>
        <Icon className="h-5 w-5 sm:h-[18px] sm:w-[18px]" strokeWidth={1.9} />
      </span>
      <p className="text-sm font-medium text-pos-slate">{label}</p>
      <p className={cx("col-start-2 text-[26px] leading-tight sm:col-span-2 sm:col-start-1 sm:mt-3 sm:text-[28px] font-bold tracking-tight", KPI_TONE[tone].value)}>
        <Amount value={value} />
      </p>
      {sub && <p className="col-start-2 text-[13px] text-pos-slate sm:col-span-2 sm:col-start-1 sm:mt-1">{sub}</p>}
    </Card>
  );
}

export function Badge({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium",
        muted ? "border border-pos-line text-pos-slate line-through decoration-pos-slate/60" : "bg-pos-fill text-pos-ink/75",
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
        "flex items-start gap-2 rounded-2xl px-4 py-3 text-sm",
        tone === "error" ? "bg-pos-rose-soft font-medium text-pos-rose-ink" : "border border-pos-line bg-pos-card text-pos-slate",
      )}
    >
      {tone === "error" && <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-5 py-10 text-center text-sm text-pos-slate">{children}</p>;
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
      className={cx(
        // En móvil sube desde abajo, como una hoja de iPhone; en pantallas grandes va al centro.
        "m-auto mb-0 max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-[24px] bg-pos-card p-0 text-pos-ink shadow-float backdrop:bg-pos-ink/40 sm:mb-auto sm:rounded-[24px]",
        size === "lg" ? "sm:w-[min(94vw,720px)]" : "sm:w-[min(92vw,440px)]",
      )}
    >
      {open && (
        <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6">
          <div className="mb-5 flex items-start justify-between gap-3">
            <h3 className="min-w-0 pt-1 text-lg leading-snug font-semibold tracking-tight break-words">{title}</h3>
            <button type="button" aria-label="Cerrar ventana" onClick={onClose} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-pos-fill text-pos-ink transition-colors hover:bg-pos-line">
              <X aria-hidden className="h-[18px] w-[18px]" />
            </button>
          </div>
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
          <Button type="submit" variant="danger" disabled={busy}>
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
      className="no-print fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full bg-pos-ink px-5 py-3 text-center text-sm font-medium text-white shadow-float lg:bottom-8"
    >
      {message}
    </div>
  ) : null;
  return { show: setMessage, node };
}
