"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/** true si la persona pidió menos movimiento en su teléfono o computadora. */
export const lessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Número que corre hasta el nuevo valor. Con `null` (todavía no hay dato) no se mueve; con menos movimiento, salta. */
export function useRollingNumber(target: number | null, ms = 450): number | null {
  const [shown, setShown] = useState(target);
  const last = useRef(target);
  useEffect(() => {
    const from = last.current ?? 0;
    if (target === null || target === from || lessMotion()) {
      last.current = target;
      setShown(target);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, Math.max(0, (now - start) / ms));
      const value = t === 1 ? target : Math.round(from + (target - from) * (1 - (1 - t) ** 3));
      last.current = value;
      setShown(value);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    // En una pestaña de fondo no hay cuadros: el monto final se pone igual, para no dejar una cifra a medias.
    const settle = setTimeout(() => {
      cancelAnimationFrame(frame);
      last.current = target;
      setShown(target);
    }, ms + 250);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
    };
  }, [target, ms]);
  return shown;
}

/** Avisa una sola vez, cuando el elemento entra en la pantalla. */
export function useSeen<T extends Element>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setSeen(true), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen];
}
