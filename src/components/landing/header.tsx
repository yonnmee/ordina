"use client";

import { Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cx } from "../base";
import { OrdinaLogo } from "../logo";
import { ContactButton } from "./contact-dialog";
import { LoginButton } from "./login-dialog";
import { BTN_BAR, BTN_LG, GHOST, PRIMARY, Tag, WRAP } from "./pieces";

const LINKS = [
  { href: "#inicio", label: "Inicio" },
  { href: "#planes", label: "Planes" },
  { href: "#ia", label: "IA", isNew: true },
];
const LINK = "flex min-h-11 items-center gap-2 rounded-full px-4 hover:bg-slate-100 hover:text-slate-900";
const ROW = "flex min-h-13 w-full items-center gap-2.5";

export function LandingHeader() {
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  // El menú del celular se cierra al tocar fuera, con Escape o si la ventana pasa a computadora.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(false);
    const outside = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close();
      toggle.current?.focus();
    };
    const wide = matchMedia("(min-width: 64rem)");
    document.addEventListener("click", outside);
    document.addEventListener("keydown", key);
    wide.addEventListener("change", close);
    return () => {
      document.removeEventListener("click", outside);
      document.removeEventListener("keydown", key);
      wide.removeEventListener("change", close);
    };
  }, [menu]);

  return (
    <header ref={ref} className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 pt-[env(safe-area-inset-top)] backdrop-blur-lg">
      <div className={cx(WRAP, "flex h-18 items-center justify-between gap-3")}>
        <a href="#inicio" aria-label="Ordina, ir al inicio" className="shrink-0">
          <OrdinaLogo className="h-8 w-auto max-[23rem]:h-6.5 sm:h-9" />
        </a>

        <nav aria-label="Principal" className="hidden items-center gap-1 font-semibold text-slate-600 lg:flex">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className={LINK}>
              {l.label} {l.isNew && <Tag>Nuevo</Tag>}
            </a>
          ))}
          <ContactButton request={{ mode: "contact" }} className={LINK}>
            Contáctanos
          </ContactButton>
        </nav>

        <div className="flex items-center gap-2 max-[23rem]:gap-0.5">
          <LoginButton className={cx(BTN_BAR, GHOST, "max-sm:hidden")} />
          <ContactButton request={{ mode: "trial" }} className={cx(BTN_BAR, PRIMARY, "max-[23rem]:px-3 max-[23rem]:text-[0.875rem]")}>
            Agenda tu prueba
          </ContactButton>
          <button
            ref={toggle}
            type="button"
            aria-expanded={menu}
            aria-controls="menu-entrada"
            aria-label={menu ? "Cerrar menú" : "Abrir menú"}
            onClick={() => setMenu(!menu)}
            className="grid size-11 place-items-center rounded-full hover:bg-slate-100 lg:hidden"
          >
            {menu ? <X aria-hidden className="size-6" /> : <Menu aria-hidden className="size-6" />}
          </button>
        </div>
      </div>

      <nav id="menu-entrada" hidden={!menu} aria-label="Menú móvil" onClick={() => setMenu(false)} className="absolute inset-x-0 top-full border-b border-slate-200 bg-white shadow-float lg:hidden">
        <div className={cx(WRAP, "grid py-3 text-[1.125rem] font-semibold")}>
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className={cx(ROW, "border-b border-slate-200")}>
              {l.label} {l.isNew && <Tag>Nuevo</Tag>}
            </a>
          ))}
          <ContactButton request={{ mode: "contact" }} className={ROW}>
            Contáctanos
          </ContactButton>
          <LoginButton className={cx(BTN_LG, GHOST, "my-2 sm:hidden")} />
        </div>
      </nav>
    </header>
  );
}
