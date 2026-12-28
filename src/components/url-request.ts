"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

/** Cuando se llega con ?nombre=valor, hace lo pedido una vez y limpia la dirección. */
export function useParamRequest(name: string, value: string, run: () => void) {
  const requested = useSearchParams().get(name) === value;
  const pathname = usePathname();
  const router = useRouter();
  const callback = useRef(run);
  callback.current = run;
  useEffect(() => {
    if (!requested) return;
    callback.current();
    router.replace(pathname, { scroll: false });
  }, [requested, pathname, router]);
}

/**
 * Llegada con ?turno=abrir o ?turno=cerrar (desde la píldora del turno): cuando los datos están al día (`settled`),
 * trae el formulario a la vista y pone el foco en su primer campo. Si no hay formulario, la petición se descarta.
 * Devuelve la ref para el <form>.
 */
export function useTurnoRequest(value: "abrir" | "cerrar", settled: boolean, onRequest?: () => void) {
  const [pending, setPending] = useState(false);
  const form = useRef<HTMLFormElement | null>(null);
  useParamRequest("turno", value, () => {
    onRequest?.();
    setPending(true);
  });
  useEffect(() => {
    if (!pending || !settled) return;
    // Se espera un instante: si justo arranca otra lectura, `settled` cambia y esto se cancela.
    const timer = setTimeout(() => {
      setPending(false);
      form.current?.scrollIntoView({ block: "start" });
      form.current?.querySelector("input")?.focus({ preventScroll: true });
    });
    return () => clearTimeout(timer);
  }, [pending, settled]);
  return useCallback((node: HTMLFormElement | null) => {
    form.current = node;
  }, []);
}
