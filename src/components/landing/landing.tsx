import { ArrowLeftRight, Camera, Check, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { OrdinaLogo } from "../logo";
import { cx, IconTile } from "../base";
import { ClosingDemo } from "./closing-demo";
import { DemoSalesProvider } from "./demo-sales";
import { Faq } from "./faq";
import { FeatureTour } from "./feature-tour";
import { LoginButton, LoginDialog } from "./login-dialog";
import { PlansSection } from "./plans-section";
import { RegisterDemo } from "./register-demo";
import { ScanDemo } from "./scan-demo";
import { SectionNav } from "./section-nav";

const landingContainer = "mx-auto w-full max-w-6xl px-4 sm:px-6";

/** Página de entrada. El inicio de sesión (`form`) va en una ventana que abre el botón «Ingresar». */
export function Landing({ form, loginOpen }: { form: ReactNode; loginOpen: boolean }) {
  return (
    <LoginDialog form={form} initialOpen={loginOpen}>
      <div data-landing className="min-h-dvh bg-pos-card">
        <header className="sticky top-0 z-30 border-b border-pos-edge bg-pos-card pt-[env(safe-area-inset-top)]">
          <div className={cx(landingContainer, "flex h-16 items-center gap-1 sm:gap-6")}>
            <a href="#inicio" aria-label="Ordina · subir al inicio" className="flex h-11 shrink-0 items-center rounded-lg">
              <OrdinaLogo className="h-8 w-auto sm:h-9" />
            </a>
            <SectionNav />
            <Link href="/register" className="hidden h-11 items-center rounded-xl bg-pos-brand-soft px-4 text-sm font-semibold whitespace-nowrap text-pos-brand-ink transition-colors hover:bg-pos-brand-soft-hover sm:inline-flex">
              Crear cuenta
            </Link>
            <LoginButton className="sm:h-11" />
          </div>
          <span aria-hidden className="scroll-progress absolute inset-x-0 -bottom-px h-0.5 bg-pos-brand" />
        </header>

        <DemoSalesProvider>
        <main>
          <section id="inicio" className="brand-wash scroll-mt-20">
            <div className={cx(landingContainer, "grid gap-8 pt-8 pb-12 lg:pt-12 lg:pb-16 min-[72rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] min-[72rem]:items-center min-[72rem]:gap-12")}>
              <div className="min-w-0">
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
                <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                  <LoginButton size="lg" className="sm:px-10" />
                  <Link href="/register" className="inline-flex h-12 items-center justify-center rounded-xl border border-pos-field bg-pos-card px-6 text-base font-semibold text-pos-brand-ink transition-colors hover:border-pos-brand">
                    Crear cuenta
                  </Link>
                </div>
              </div>
              <RegisterDemo />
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
                  <ClosingDemo />
                </article>
                <article className="flex flex-col gap-5 rounded-panel bg-pos-fill p-5 sm:p-7">
                  <Heading icon={Camera} title="Sube una foto y revisa" text="Toma una foto o sube el PDF de tu menú, una factura o un conduce. Ordina lo lee y tú lo revisas antes de guardar." />
                  <ScanDemo />
                </article>
              </div>

              <FeatureTour />
            </div>
          </section>

          <PlansSection />
          <Faq />
        </main>
        </DemoSalesProvider>

        <footer className="border-t border-pos-edge pb-[env(safe-area-inset-bottom)]">
          <div className={cx(landingContainer, "flex flex-col items-center gap-3 py-8 text-center sm:flex-row sm:justify-between sm:text-left")}>
            <OrdinaLogo className="h-8 w-auto" />
            <p className="text-sm text-pos-slate">Ventas, gastos, turnos y cierre diario para tu negocio.</p>
            <LoginButton />
          </div>
        </footer>
      </div>
    </LoginDialog>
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
