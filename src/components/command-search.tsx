"use client";

import { CornerDownLeft, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { searchFunctions } from "@/lib/navigation";
import { useBusiness } from "./business-context";
import { navIcon } from "./nav-icons";
import { useGo } from "./nav-state";
import { cx } from "./ui";

const OPEN_EVENT = "ordina:buscar";

/** Abre el buscador de funciones (botón Buscar, buscador de Inicio…), si se quiere con algo ya escrito. */
export function openCommandSearch(query = "") {
  window.dispatchEvent(new CustomEvent<string>(OPEN_EVENT, { detail: query }));
}

/** "⌘K" en Apple, "Ctrl+K" en lo demás. */
export function useSearchShortcut(): string {
  return useSyncExternalStore(
    () => () => {},
    () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl+K"),
    () => "Ctrl+K",
  );
}

const isTyping = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/** Ventana de comandos: ir a cualquier función escribiendo. Va una sola vez, en el layout del panel. */
export function CommandSearch() {
  const { canManage } = useBusiness();
  const go = useGo();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const show = (text: string) => {
      setQuery(text);
      setIndex(0);
      setOpen(true);
    };
    const onOpen = (e: Event) => show((e as CustomEvent<string>).detail);
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const combo = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k";
      const slash = e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !isTyping(e.target);
      if (!combo && !slash) return;
      if (dialog.current?.open) {
        if (combo) {
          e.preventDefault();
          setOpen(false);
        }
        return;
      }
      // Con otra ventana abierta (un cobro, una anulación) no se le pone nada encima.
      if (document.querySelector("dialog[open]")) return;
      e.preventDefault();
      show("");
    };
    window.addEventListener(OPEN_EVENT, onOpen);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_EVENT, onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      input.current?.focus();
    }
    // Al cerrar, el navegador devuelve el foco a donde estaba.
    if (!open && d.open) d.close();
  }, [open]);

  const text = query.trim();
  const options = [
    ...searchFunctions(query, canManage).map((r) => ({ key: r.id, label: r.label, group: r.group, href: r.href, icon: navIcon(r.id) })),
    ...(text ? [{ key: "ventas-y-gastos", label: `Buscar «${text}» en ventas y gastos`, group: null, href: `/transacciones?q=${encodeURIComponent(text)}`, icon: Search }] : []),
  ];
  const active = Math.min(index, options.length - 1);

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, listId]);

  function choose(href: string) {
    dialog.current?.close();
    setOpen(false);
    go(href);
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Buscar funciones"
      onClose={() => setOpen(false)}
      onClick={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
      className="no-print mx-auto mt-[max(0.75rem,8dvh)] mb-auto w-[min(94vw,36rem)] max-w-none overflow-hidden rounded-panel bg-pos-card p-0 text-pos-ink shadow-float backdrop:bg-pos-scrim/45 backdrop:backdrop-blur-[3px]"
    >
      {open && (
        <div className="flex max-h-[min(70dvh,32rem)] flex-col">
          <div className="flex shrink-0 items-center gap-3 border-b border-pos-edge px-4">
            <Search aria-hidden className="h-5 w-5 shrink-0 text-pos-link" strokeWidth={2.2} />
            <input
              ref={input}
              type="text"
              role="combobox"
              aria-label="Buscar funciones"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={options.length ? `${listId}-${active}` : undefined}
              autoComplete="off"
              enterKeyHint="go"
              placeholder="¿Qué quieres hacer?"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  setIndex((active + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
                } else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (options[active]) choose(options[active].href);
                }
              }}
              className="h-14 min-w-0 flex-1 bg-transparent text-base placeholder:text-pos-muted focus-visible:outline-none!"
            />
            <button type="button" onClick={() => setOpen(false)} className="h-9 shrink-0 rounded-lg border border-pos-edge px-2.5 text-xs font-medium text-pos-slate hover:border-pos-brand">
              Esc
            </button>
          </div>
          <ul id={listId} role="listbox" aria-label="Funciones" className="min-h-0 overflow-y-auto p-2">
            {options.map((o, i) => (
              <li
                key={o.key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onPointerMove={() => setIndex(i)}
                onClick={() => choose(o.href)}
                className={cx("flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-1.5", i === active ? "bg-pos-brand-soft text-pos-brand-ink" : "text-pos-ink")}
              >
                <o.icon aria-hidden className="h-5 w-5 shrink-0" strokeWidth={1.8} />
                <span className="min-w-0 flex-1 text-[0.9375rem] font-medium break-words">{o.label}</span>
                {o.group && <span className="hidden shrink-0 text-xs text-pos-slate sm:block">{o.group}</span>}
                {i === active && <CornerDownLeft aria-hidden className="h-4 w-4 shrink-0" />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </dialog>
  );
}
