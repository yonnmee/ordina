"use client";

import { usePathname, useRouter } from "next/navigation";
import { useSyncExternalStore, type MouseEvent } from "react";
import { HOME, NAV_GROUPS, SETTINGS, CHARGE, type NavItem } from "@/lib/navigation";

const ALL: NavItem[] = [HOME, CHARGE, SETTINGS, ...NAV_GROUPS.flatMap((g) => g.items)];

const split = (href: string) => {
  const [path, hash] = href.split("#");
  return { path, hash: hash ? `#${hash}` : "" };
};

export const isUnder = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`);

/**
 * Las pestañas con <a href="#…"> crean entradas del historial sin los datos de Next: al volver atrás desde otra
 * pantalla, la dirección cambiaba y la pantalla no. replaceState (que Next intercepta) se los pone.
 */
function keepNextHistory() {
  if (!window.history.state?.__NA) window.history.replaceState(null, "", window.location.href);
}

function watchHash(notify: () => void) {
  window.addEventListener("hashchange", keepNextHistory);
  window.addEventListener("hashchange", notify);
  window.addEventListener("popstate", notify);
  return () => {
    window.removeEventListener("hashchange", keepNextHistory);
    window.removeEventListener("hashchange", notify);
    window.removeEventListener("popstate", notify);
  };
}

/** La parte # de la dirección. El servidor no la conoce: al hidratar va vacía y React la corrige. */
function useHash(): string {
  // Función nueva en cada dibujo a propósito: Next cambia la dirección después de dibujar y React la vuelve a mirar.
  return useSyncExternalStore(
    watchHash,
    () => window.location.hash,
    () => "",
  );
}

/** La única opción del menú que corresponde a la pantalla actual. */
export function useActiveId(): string | null {
  const pathname = usePathname();
  const hash = useHash();
  const here = ALL.filter((i) => isUnder(pathname, split(i.href).path));
  // En Impuestos varias opciones comparten pantalla: manda el #; sin # (o uno desconocido) es la primera pestaña.
  return (here.find((i) => split(i.href).hash === hash) ?? here[0])?.id ?? null;
}

/**
 * Ir a otra pestaña de la pantalla en la que ya se está (/impuestos#compras). Next cambia la dirección sin avisar
 * con `hashchange`, que es lo que escucha la pantalla: aquí se cambia y se avisa. Devuelve false si es otra pantalla.
 */
function goToTab(pathname: string, href: string): boolean {
  const { path, hash } = split(href);
  if (!hash || path !== pathname) return false;
  if (window.location.hash !== hash) {
    window.history.pushState(null, "", href);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
  window.scrollTo({ top: 0 });
  return true;
}

/** Para el onClick de los <Link> del menú. */
export function useTabClick() {
  const pathname = usePathname();
  return (e: MouseEvent, href: string) => {
    // Con Ctrl o ⌘ se abre en otra pestaña del navegador, como cualquier enlace.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (goToTab(pathname, href)) e.preventDefault();
  };
}

/** Navegar desde el código (buscador de funciones). */
export function useGo() {
  const pathname = usePathname();
  const router = useRouter();
  return (href: string) => {
    if (!goToTab(pathname, href)) router.push(href);
  };
}
