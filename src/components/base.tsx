// Piezas sin estado, que también pueden usar los componentes del servidor (ui.tsx es solo del navegador).
import type { LucideIcon } from "lucide-react";

export function cx(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

/** income = ingresos, expense = gastos, amber = necesita atención; lo demás, neutral. */
export type KpiTone = "neutral" | "income" | "expense" | "amber";
const TILE_TONE: Record<KpiTone, string> = {
  neutral: "bg-pos-brand text-white",
  income: "bg-pos-brand text-white",
  expense: "bg-pos-rose text-white",
  amber: "bg-pos-amber-soft text-pos-amber-ink",
};

/** Icono en un cuadrito redondeado relleno del color de su significado (azul de marca si no tiene otro). */
export function IconTile({ icon: Icon, tone = "neutral", size = "md", className }: { icon: LucideIcon; tone?: KpiTone; size?: "sm" | "md"; className?: string }) {
  return (
    <span aria-hidden className={cx("flex shrink-0 items-center justify-center", size === "sm" ? "h-9 w-9 rounded-lg" : "h-11 w-11 rounded-xl", TILE_TONE[tone], className)}>
      <Icon className={size === "sm" ? "h-[18px] w-[18px]" : "h-[22px] w-[22px]"} strokeWidth={2} />
    </span>
  );
}
