import { ArrowLeftRight, Camera, ChartColumn, Check, ClipboardList, FileText, Package, Receipt, ShoppingBag, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { OrdinaLogo } from "../logo";
import { cx, IconTile } from "../base";
import { Faq } from "./faq";
import { PlansSection } from "./plans-section";
import { ProductMockup } from "./product-mockup";

const ANCHORS = [
  { href: "#funciones", label: "Funciones" },
  { href: "#planes", label: "Planes" },
  { href: "#preguntas", label: "Preguntas" },
];

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: ShoppingBag, title: "Ventas", text: "Toca el producto y cobra en efectivo, tarjeta, transferencia o mixto. Si algo salió mal, se anula con su motivo." },
  { icon: Receipt, title: "Gastos", text: "Anota lo que sale de la caja o del banco, con su categoría." },
  { icon: ClipboardList, title: "Pedidos", text: "De pendiente a entregado, con abono y cobro al entregar." },
  { icon: Package, title: "Inventario", text: "Entradas, salidas y conteo, con aviso cuando algo se está acabando." },
  { icon: ChartColumn, title: "Reportes", text: "Por turno o por fechas, con gráficas. Se imprimen o se bajan en CSV." },
  { icon: FileText, title: "Comprobantes fiscales", text: "NCF, compras con comprobante y los reportes 606, 607 y 608 de apoyo para tu contador." },
];

const landingContainer = "mx-auto w-full max-w-6xl px-4 sm:px-6";

export function Landing({ form }: { form: ReactNode }) {
  return (
    <div className="min-h-dvh bg-pos-card">
      <header className="sticky top-0 z-30 border-b border-pos-edge bg-pos-card pt-[env(safe-area-inset-top)]">
        <div className={cx(landingContainer, "flex h-16 items-center gap-2 sm:gap-6")}>
          <a href="#inicio" aria-label="Ordina · subir al inicio" className="flex h-11 shrink-0 items-center rounded-lg">
            <OrdinaLogo className="h-8 w-auto sm:h-9" />
          </a>
          <nav aria-label="Secciones de la página" className="ml-auto flex items-center md:ml-4 md:mr-auto">
            {ANCHORS.map((a) => (
              <a
                key={a.href}
                href={a.href}
                className={cx("h-11 items-center rounded-lg px-3 text-[0.9375rem] font-semibold text-pos-slate hover:text-pos-brand-ink", a.href === "#planes" ? "flex" : "hidden md:flex")}
              >
                {a.label}
              </a>
            ))}
          </nav>
          <Link href="/register" className="inline-flex h-11 items-center rounded-xl bg-pos-brand-soft px-4 text-sm font-semibold whitespace-nowrap text-pos-brand-ink transition-colors hover:bg-pos-field">
            Crear cuenta
          </Link>
        </div>
      </header>

      <main>
        <section id="inicio" className="brand-wash scroll-mt-20">
          {/* En el teléfono primero va el acceso; en computadora, a la derecha. */}
          <div className={cx(landingContainer, "flex flex-col gap-8 pt-4 pb-12 lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-[auto_1fr] lg:gap-x-12 lg:gap-y-7 lg:pt-8 lg:pb-16")}>
            <div className="order-2 lg:order-none lg:col-start-1 lg:row-start-1">
              <h1 className="text-(length:--text-display) leading-[1.08] font-bold tracking-[-0.025em] text-balance text-pos-ink">
                Vende, cobra y <span className="text-pos-brand">cuadra tu caja</span> en un solo lugar
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-pos-slate sm:text-lg">
                Ordina junta las ventas, los gastos, los turnos, los pedidos y el inventario de tu negocio, con los montos en RD$.
              </p>
              <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-pos-ink">
                {["Funciona desde el navegador", "Cierre de turno con cuadre"].map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    <span aria-hidden className="flex h-5 w-5 items-center justify-center rounded-full bg-pos-brand text-white">
                      <Check className="h-3 w-3" strokeWidth={3.2} />
                    </span>
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div id="entrar" className="order-1 w-full max-w-md self-center justify-self-center lg:order-none lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
              {form}
            </div>
            <div className="order-3 min-w-0 lg:order-none lg:col-start-1 lg:row-start-2">
              <ProductMockup />
            </div>
          </div>
        </section>

        <section id="funciones" aria-labelledby="titulo-funciones" className="scroll-mt-16 py-14 sm:py-20">
          <div className={landingContainer}>
            <h2 id="titulo-funciones" className="max-w-2xl text-(length:--text-title) leading-tight font-bold tracking-[-0.02em] text-balance text-pos-ink">
              Lo que haces <span className="text-pos-brand">todos los días</span>, sin cuaderno ni calculadora
            </h2>

            <div className="mt-8 grid gap-4 lg:grid-cols-2">
              <article className="flex flex-col gap-5 rounded-panel bg-pos-fill p-5 sm:p-7">
                <Heading icon={ArrowLeftRight} title="El turno cierra cuadrado" text="Abres la caja, vendes y al final cuentas el efectivo. Ordina calcula lo que debe haber y te dice si sobra o falta." />
                <dl aria-label="Ejemplo de cierre de turno" className="mt-auto rounded-card border border-pos-edge bg-pos-card p-4 text-sm">
                  <Line label="Efectivo esperado en caja" value="RD$ 4,350.00" />
                  <Line label="Efectivo contado" value="RD$ 4,350.00" />
                  <div className="mt-2 flex items-center justify-between border-t border-pos-line pt-3">
                    <dt className="text-xs text-pos-slate">Ejemplo</dt>
                    <dd className="rounded-full bg-pos-ok-soft px-3 py-1 text-xs font-bold text-pos-ok-ink">Cuadra</dd>
                  </div>
                </dl>
              </article>
              <article className="flex flex-col gap-5 rounded-panel bg-pos-fill p-5 sm:p-7">
                <Heading icon={Camera} title="Sube una foto y revisa" text="Toma una foto o sube el PDF de tu menú, una factura o un conduce. Ordina lo lee y tú lo revisas antes de guardar." />
                <ul aria-label="Ejemplo de lo leído de una foto" className="mt-auto divide-y divide-pos-line rounded-card border border-pos-edge bg-pos-card px-4 text-sm">
                  {[
                    ["Harina 25 lb", "RD$ 950.00"],
                    ["Aceite 1 galón", "RD$ 625.00"],
                    ["Queso 5 lb", "RD$ 1,100.00"],
                  ].map(([name, price]) => (
                    <li key={name} className="flex items-center gap-3 py-3">
                      <Check aria-hidden className="h-4 w-4 shrink-0 text-pos-brand" strokeWidth={2.8} />
                      <span className="min-w-0 flex-1 truncate">{name}</span>
                      <span className="font-semibold whitespace-nowrap tabular-nums">{price}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </div>

            <ul className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f) => (
                <li key={f.title}>
                  <Heading {...f} />
                </li>
              ))}
            </ul>
          </div>
        </section>

        <PlansSection />
        <Faq />
      </main>

      <footer className="border-t border-pos-edge pb-[env(safe-area-inset-bottom)]">
        <div className={cx(landingContainer, "flex flex-col items-center gap-3 py-8 text-center sm:flex-row sm:justify-between sm:text-left")}>
          <OrdinaLogo className="h-8 w-auto" />
          <p className="text-sm text-pos-slate">Ventas, gastos, turnos y cierre diario para tu negocio.</p>
          <a href="#entrar" className="inline-flex h-11 items-center text-sm font-semibold text-pos-link underline-offset-2 hover:underline">
            Iniciar sesión
          </a>
        </div>
      </footer>
    </div>
  );
}

function Heading({ icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="flex items-start gap-4">
      <IconTile icon={icon} />
      <div className="min-w-0">
        <h3 className="text-lg leading-snug font-bold text-pos-ink">{title}</h3>
        <p className="mt-1 text-[0.9375rem] leading-relaxed text-pos-slate">{text}</p>
      </div>
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className="text-pos-slate">{label}</dt>
      <dd className="font-semibold whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  );
}
