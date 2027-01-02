import { Barcode, FileCheck, FileSpreadsheet, Globe, Landmark, Mail, Printer, ScanText, ShieldCheck, Wallet } from "lucide-react";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { cx } from "../base";
import { OrdinaLogo } from "../logo";
import { ContactButton, ContactDialog } from "./contact-dialog";
import { Faq } from "./faq";
import { LandingHeader } from "./header";
import { HeroDemo } from "./hero-demo";
import { LoginButton, LoginDialog } from "./login-dialog";
import { ModulesSection } from "./modules-section";
import { BTN_LG, ClaudeIcon, GHOST, H2, LIFT, PRIMARY, Soon, WhatsAppIcon, WRAP } from "./pieces";
import { PlansSection } from "./plans-section";
import { ShiftDemo } from "./shift-demo";

// Letras solo de la entrada. next/font las sirve desde nuestro servidor, igual que Manrope en el panel.
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

const BENEFITS = [
  { icon: Globe, title: "Catálogo online integrado", text: "Recibe pedidos por web o WhatsApp directo a tu pantalla de ventas." },
  { icon: Wallet, title: "Separación real de dinero", text: "Distingue al instante lo que hay en gaveta física vs. cuentas bancarias." },
  { icon: ShieldCheck, title: "Auditoría y trazabilidad", text: "Registro exacto de quién anuló una venta, modificó un precio o cerró un turno." },
  { icon: FileCheck, title: "Reportes listos para tu contador", text: "Descarga tus archivos .txt para la DGII y resúmenes de ITBIS en un clic." },
];

/** `soon`: todavía no existe en Ordina. */
const INTEGRATIONS: { name: string; icon: ReactNode; soon?: true }[] = [
  { name: "DGII e-CF", icon: <Landmark aria-hidden />, soon: true },
  { name: "WhatsApp", icon: <WhatsAppIcon className="text-[#128C4A]" /> },
  { name: "Impresoras Térmicas 58/80mm", icon: <Printer aria-hidden />, soon: true },
  { name: "Excel / CSV", icon: <FileSpreadsheet aria-hidden className="text-green-700" /> },
  { name: "Google Vision OCR", icon: <ScanText aria-hidden /> },
  { name: "Claude / IA", icon: <ClaudeIcon className="text-[#C15F3C]" />, soon: true },
  { name: "Lectores de Código de Barras", icon: <Barcode aria-hidden />, soon: true },
  { name: "Email / SMTP", icon: <Mail aria-hidden /> },
];

const FOOT = "inline-flex min-h-11 items-center gap-2 py-1.5 text-left text-slate-600 hover:text-pos-brand-hover hover:underline";

/** Página de entrada. El inicio de sesión (`form`) va en una ventana que abre el botón «Acceder». */
export function Landing({ form, loginOpen }: { form: ReactNode; loginOpen: boolean }) {
  return (
    <LoginDialog form={form} initialOpen={loginOpen}>
      <div data-landing className={cx(jakarta.className, mono.variable, "min-h-dvh bg-white text-slate-900")}>
        <ContactDialog>
          <LandingHeader />
          <main>
            <section id="inicio" aria-labelledby="titulo-inicio" className="relative scroll-mt-18 overflow-hidden">
              <div className={cx(WRAP, "relative z-10 pt-12 text-center sm:pt-18")}>
                <h1 id="titulo-inicio" className="mx-auto max-w-[56rem] text-[2.25rem] leading-[1.08] font-extrabold tracking-[-0.035em] text-balance sm:text-[3rem] lg:text-[3.5rem]">
                  Gestiona tus ventas, caja y facturación sin complicaciones y desde cualquier lugar.
                </h1>
                <p className="mx-auto mt-5 max-w-[44rem] text-[1.125rem] leading-relaxed text-pretty text-slate-600">
                  Punto de venta, control de gastos, cuadre de turnos, reportes fiscales DGII (606/607) e inteligencia artificial en una sola plataforma.
                </p>
                <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
                  <ContactButton request={{ mode: "trial" }} className={cx(BTN_LG, PRIMARY)}>Agenda tu prueba</ContactButton>
                  <a href="#planes" className={cx(BTN_LG, GHOST)}>Ver planes y precios</a>
                </div>
              </div>
              <div className="relative mt-12 pb-16 sm:mt-14 lg:pb-24">
                {/* El aro de la «O» de Ordina, detrás del panel. */}
                <svg aria-hidden viewBox="0 0 1000 1000" className="absolute -top-16 left-1/2 w-[72rem] max-w-none -translate-x-1/2 sm:-top-18 sm:w-[86rem]">
                  <defs>
                    <linearGradient id="aro" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0" stopColor="#E0F2FE" />
                      <stop offset=".5" stopColor="#BAE6FD" />
                      <stop offset="1" stopColor="#DBEAFE" />
                    </linearGradient>
                  </defs>
                  <ellipse cx="500" cy="500" rx="385" ry="425" transform="rotate(28 500 500)" fill="none" stroke="url(#aro)" strokeWidth="120" />
                </svg>
                <div className={cx(WRAP, "relative")}>
                  <HeroDemo />
                </div>
              </div>
            </section>

            <ModulesSection />

            <section id="mas" aria-labelledby="titulo-mas" className="scroll-mt-18 py-20 sm:py-28">
              <div className={cx(WRAP, "grid grid-cols-[minmax(0,1fr)] items-center gap-12 lg:grid-cols-[1.1fr_1fr] lg:gap-20")}>
                <div>
                  <h2 id="titulo-mas" className={H2}>Más que un POS</h2>
                  <ul className="mt-9 grid gap-7">
                    {BENEFITS.map(({ icon: Icon, title, text }) => (
                      <li key={title} className="flex gap-4">
                        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sky-100 text-pos-brand">
                          <Icon aria-hidden className="size-6" />
                        </span>
                        <div>
                          <h3 className="text-[1.125rem] leading-7 font-bold">{title}</h3>
                          <p className="mt-1 leading-relaxed text-pretty text-slate-600">{text}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
                <ShiftDemo />
              </div>
            </section>

            <section id="integraciones" aria-labelledby="titulo-integraciones" className="bg-slate-50 py-16 sm:py-20">
              <div className={cx(WRAP, "text-center")}>
                <h2 id="titulo-integraciones" className={H2}>Se conecta con lo que ya usas.</h2>
                <ul className="mx-auto mt-9 flex max-w-[60rem] flex-wrap justify-center gap-3">
                  {INTEGRATIONS.map(({ name, icon, soon }) => (
                    <li key={name} className={cx("flex items-center gap-2.5 rounded-full border border-slate-200 bg-white py-3 pr-5 pl-4 text-left font-semibold", LIFT)}>
                      <span className="text-pos-brand [&>svg]:size-5">{icon}</span>
                      {name} {soon && <Soon />}
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            <PlansSection />
            <Faq />

            <section aria-labelledby="titulo-final" className="relative overflow-hidden bg-pos-brand text-white">
              <svg aria-hidden viewBox="0 0 1000 1000" className="absolute top-1/2 -right-72 w-[52rem] max-w-none -translate-y-1/2 text-pos-brand-hover">
                <ellipse cx="500" cy="500" rx="360" ry="410" transform="rotate(28 500 500)" fill="none" stroke="currentColor" strokeWidth="130" />
              </svg>
              <div className={cx(WRAP, "relative py-20 sm:py-24")}>
                <h2 id="titulo-final" className="max-w-[44rem] text-[2rem] leading-[1.1] font-extrabold tracking-[-0.03em] text-balance sm:text-[3rem]">
                  Lleva el control de tu negocio al siguiente nivel.
                </h2>
                <p className="mt-4 text-[1.125rem]">Agenda una prueba personalizada sin compromiso.</p>
                <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                  <ContactButton request={{ mode: "trial" }} className={cx(BTN_LG, "bg-white text-pos-brand-hover hover:bg-sky-100 focus-visible:outline-white")}>Agenda tu prueba</ContactButton>
                  <LoginButton className={cx(BTN_LG, "border border-white hover:bg-pos-brand-hover focus-visible:outline-white")} />
                </div>
              </div>
            </section>
          </main>

          <footer className="pb-[env(safe-area-inset-bottom)]">
            <div className={cx(WRAP, "grid grid-cols-2 gap-x-6 gap-y-10 py-14 lg:grid-cols-[1.7fr_1fr_1fr_1fr]")}>
              <div className="max-lg:col-span-2">
                <OrdinaLogo className="h-9 w-auto" />
                <p className="mt-4 max-w-[20rem] leading-relaxed text-slate-600">Software POS y control de caja en la nube hecho en República Dominicana</p>
              </div>
              <FootColumn title="Producto">
                <a className={FOOT} href="#planes">Planes</a>
                <a className={FOOT} href="#ia">IA</a>
                <a className={cx(FOOT, "flex-wrap")} href="#ecf">Facturación e-CF <Soon /></a>
                <LoginButton className={FOOT} />
              </FootColumn>
              <FootColumn title="Soporte">
                <ContactButton request={{ mode: "trial" }} className={FOOT}>Agenda tu prueba</ContactButton>
                <ContactButton request={{ mode: "contact" }} className={FOOT}>Contáctanos</ContactButton>
                <a className={cx(FOOT, "flex-wrap")} href="#migracion">Migración desde Excel <Soon /></a>
              </FootColumn>
              {/* Cuando los documentos estén publicados, cambia estos botones por enlaces. */}
              <FootColumn title="Legal" className="max-lg:col-span-2">
                <ContactButton request={{ mode: "contact", topic: "Términos y condiciones" }} className={FOOT}>Términos y condiciones</ContactButton>
                <ContactButton request={{ mode: "contact", topic: "Política de privacidad" }} className={FOOT}>Política de privacidad</ContactButton>
              </FootColumn>
            </div>
            <div className={WRAP}>
              <p className="border-t border-slate-200 py-6 text-[0.875rem] text-slate-600">© {new Date().getFullYear()} Ordina</p>
            </div>
          </footer>
        </ContactDialog>
      </div>
    </LoginDialog>
  );
}

function FootColumn({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <h2 className="mb-1 font-bold">{title}</h2>
      <div className="flex flex-col items-start">{children}</div>
    </div>
  );
}
