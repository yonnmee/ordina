"use client";

import { ArrowDown, ArrowUp, Minus, Plus, Search, TriangleAlert, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { getCurrencySymbol } from "@/lib/money";

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx("rounded-card border border-pos-edge bg-pos-card shadow-card", className)} {...rest}>
      {children}
    </div>
  );
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-pos-line px-5 py-3">
      <h2 className="text-[1.0625rem] leading-snug font-semibold text-pos-ink">{children}</h2>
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
        "inline-flex items-center justify-center gap-1.5 rounded-xl font-medium whitespace-nowrap transition-[color,background-color,border-color,box-shadow] [&_svg]:h-[1.15em] [&_svg]:w-[1.15em] [&_svg]:shrink-0 disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" && "h-9 px-3 text-[13px]",
        size === "md" && "h-11 px-4 text-sm sm:h-10",
        size === "lg" && "h-12 px-5 text-base",
        variant === "primary" && "bg-pos-brand font-semibold text-white shadow-[0_2px_6px_rgb(8_102_232/0.24)] hover:bg-pos-brand-hover active:shadow-none disabled:shadow-none",
        variant === "soft" && "bg-pos-fill text-pos-brand-ink hover:bg-pos-edge",
        variant === "danger" && "bg-pos-rose font-semibold text-white hover:bg-pos-rose-ink",
        variant === "outline" && "border border-pos-field bg-pos-card text-pos-ink hover:border-pos-brand hover:text-pos-brand-ink",
        variant === "ghost" && "text-pos-slate hover:bg-pos-fill hover:text-pos-brand-ink",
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
      <label htmlFor={id} className="text-[0.8125rem] font-medium text-pos-slate">
        {label}
      </label>
      {children(id)}
      {hint && <p className="text-xs text-pos-slate">{hint}</p>}
    </div>
  );
}

// 16 px en móvil: con letra más pequeña, el iPhone acerca la página al escribir.
export const inputClass =
  "h-11 w-full rounded-xl border border-pos-field bg-pos-card px-3.5 text-base text-pos-ink placeholder:text-pos-muted transition-[border-color,box-shadow] hover:border-pos-brand/50 focus:border-pos-brand focus:outline-none focus:ring-3 focus:ring-pos-brand/15 disabled:bg-pos-soft sm:h-10 sm:text-sm";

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

/** Campo de dinero en la moneda del negocio: se escribe como texto y se convierte a centavos con parseRdToCents. */
export function MoneyInput(props: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm font-medium text-pos-slate">
        {getCurrencySymbol()}
      </span>
      <input
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        {...props}
        className={cx(inputClass, getCurrencySymbol().length > 3 ? "pl-16" : "pl-13", "tabular-nums", props.className)}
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
          "rounded-lg border border-transparent bg-transparent text-center text-base font-semibold text-pos-ink tabular-nums focus:border-pos-brand focus:ring-2 focus:ring-pos-brand/15 focus:outline-none",
        )}
      />
      <button
        type="button"
        aria-label={`Sumar uno: ${label}`}
        disabled={value >= max}
        onClick={() => onChange(clamp(value + 1))}
        className={cx(box, "flex shrink-0 items-center justify-center rounded-full bg-pos-brand text-white transition-colors hover:bg-pos-brand-hover disabled:opacity-40")}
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
    <div role="radiogroup" aria-label={label} className="flex rounded-full border border-pos-edge bg-pos-soft p-0.5">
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
              // El ancho sigue al texto: con tres opciones en una columna angosta, la más larga toma más espacio.
              "min-w-0 flex-auto truncate rounded-full px-1.5 font-medium transition-colors sm:px-2.5",
              size === "md" ? "h-10 text-[13px] sm:h-9 sm:text-sm" : "h-8 text-xs",
              active ? "bg-pos-brand font-semibold text-white shadow-[0_1px_4px_rgb(8_102_232/0.3)]" : "text-pos-slate hover:text-pos-brand-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Monto grande: el símbolo de la moneda va más pequeño para que destaque la cifra. */
export function Amount({ value, className }: { value: string; className?: string }) {
  const symbol = getCurrencySymbol();
  const negative = value.startsWith("−");
  const rest = negative ? value.slice(1) : value;
  const match = rest.startsWith(`${symbol} `);
  return (
    <span className={cx("whitespace-nowrap tabular-nums", className)}>
      {match ? (
        <>
          {negative && "−"}
          <span className="text-[0.8em] font-semibold">{symbol} </span>
          {rest.slice(symbol.length + 1)}
        </>
      ) : (
        value
      )}
    </span>
  );
}

/** income = ingresos, expense = gastos, amber = necesita atención; lo demás, neutral. */
export type KpiTone = "neutral" | "income" | "expense" | "amber";
const KPI_TONE: Record<KpiTone, string> = {
  neutral: "bg-pos-fill text-pos-brand",
  income: "bg-pos-brand-soft text-pos-brand",
  expense: "bg-pos-expense-soft text-pos-expense",
  amber: "bg-pos-amber-soft text-pos-amber-ink",
};

/** Tarjeta de métrica: icono, nombre, cifra y contexto. Con `href` toda la tarjeta es un enlace; `trend` es el cambio en % y `accent` pinta la cifra de azul. */
export function Kpi({
  label,
  value,
  sub,
  tone = "neutral",
  icon: Icon,
  href,
  trend,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: KpiTone;
  icon: LucideIcon;
  href?: string;
  trend?: number | null;
  accent?: boolean;
}) {
  const body = (
    <span className="flex items-start gap-3 @min-[17rem]:gap-4">
      <span aria-hidden className={cx("flex h-11 w-11 shrink-0 items-center justify-center rounded-full @min-[17rem]:h-15 @min-[17rem]:w-15", KPI_TONE[tone])}>
        <Icon className="h-5 w-5 @min-[17rem]:h-7 @min-[17rem]:w-7" strokeWidth={2} fill="currentColor" fillOpacity={0.2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base leading-snug font-medium text-pos-ink">{label}</span>
        {/* La cifra se ajusta al ancho de la tarjeta, para que un monto de millones no se salga. */}
        <span className={cx("mt-1 block text-[clamp(1.125rem,8cqi,1.75rem)] leading-tight font-bold", accent ? "text-pos-brand" : "text-pos-ink")}>
          <Amount value={value} />
        </span>
        {(sub || (trend !== null && trend !== undefined)) && (
          <span className="mt-1.5 flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-pos-slate">
            {sub}
            {trend !== null && trend !== undefined && <Trend value={trend} />}
          </span>
        )}
      </span>
    </span>
  );
  const box = "print-card @container block h-full min-w-0 rounded-card border border-pos-edge bg-pos-card p-4 sm:p-5 shadow-card";
  return href ? (
    <Link href={href} className={cx(box, "transition-[border-color,box-shadow] hover:border-pos-field hover:shadow-hover")}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

/** Cambio en % frente al período anterior. */
export function Trend({ value }: { value: number }) {
  const Icon = !value ? Minus : value > 0 ? ArrowUp : ArrowDown;
  return (
    <span
      title="Frente al período anterior"
      className={cx("flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", !value ? "bg-pos-fill text-pos-slate" : value > 0 ? "bg-pos-ok-soft text-pos-ok-ink" : "bg-pos-rose-soft text-pos-rose-ink")}
    >
      <Icon aria-hidden className="h-3 w-3" strokeWidth={2.6} />
      <span className="tabular-nums">{Math.abs(value)}%</span>
      <span className="sr-only">{value > 0 ? "más" : value < 0 ? "menos" : ""} frente al período anterior</span>
    </span>
  );
}

const BADGE_TONE = {
  neutral: "bg-pos-fill text-pos-slate",
  brand: "bg-pos-brand-soft text-pos-brand-ink",
  ok: "bg-pos-ok-soft text-pos-ok-ink",
  danger: "bg-pos-rose-soft text-pos-rose-ink",
  warn: "bg-pos-amber-soft text-pos-amber-ink",
};

/** Etiqueta de estado o categoría. */
export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: keyof typeof BADGE_TONE }) {
  return <span className={cx("inline-flex max-w-full items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", BADGE_TONE[tone])}>{children}</span>;
}

/** Control de la vista (período, fechas) que en pantallas grandes queda a la derecha del título de la página. */
export function PageAction({ children }: { children: ReactNode }) {
  return <div className="sm:w-52 md:-mt-[3.625rem] md:self-end">{children}</div>;
}

/** Enlace con forma de botón principal. */
export const linkButtonClass =
  "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-pos-brand px-5 text-sm font-semibold text-white shadow-[0_2px_6px_rgb(8_102_232/0.24)] transition-colors hover:bg-pos-brand-hover";

export function Alert({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "error" }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx(
        "flex items-start gap-2 rounded-2xl px-4 py-3 text-sm",
        tone === "error" ? "bg-pos-rose-soft font-medium text-pos-rose-ink" : "border border-pos-edge bg-pos-card text-pos-slate",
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

/** Estado vacío con una acción clara: dice qué falta y cómo seguir. */
export function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-pos-field bg-pos-soft px-6 py-10 text-center">
      <span aria-hidden className="flex h-11 w-11 items-center justify-center rounded-full bg-pos-brand-soft text-pos-brand">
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
      className={cx(
        // En móvil sube desde abajo, como una hoja de iPhone; en pantallas grandes va al centro.
        "m-auto mb-0 max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-panel bg-pos-card p-0 text-pos-ink shadow-float backdrop:bg-pos-navy/45 backdrop:backdrop-blur-[3px] sm:mb-auto sm:rounded-panel",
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
  children,
}: {
  open: boolean;
  what: string;
  /** Campos extra, antes del motivo. */
  children?: ReactNode;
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
        {children}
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
      className="no-print fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-50 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full bg-pos-navy px-5 py-3 text-center text-sm font-medium text-white shadow-float md:bottom-8"
    >
      {message}
    </div>
  ) : null;
  return { show: setMessage, node };
}
