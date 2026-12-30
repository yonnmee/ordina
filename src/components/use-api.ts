"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { createCache, EMPTY } from "@/lib/cache";
import { api } from "@/lib/client";

const cache = createCache((url) => api<unknown>(url));

/** Cambia al instante lo que muestran las pantallas que usan esa ruta. */
export const updateApi = cache.update;

/** Pantallas que leen con api() directo: registran aquí cómo volver a leer para que "Actualizar" las incluya. */
const reloaders = new Set<() => unknown>();

/** Botón "Actualizar": vuelve a leer lo que está en pantalla. */
export async function refreshApi() {
  await Promise.all([cache.refresh(), ...[...reloaders].map((run) => run())]);
}

export function useRefresh(run: () => unknown) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    const call = () => latest.current();
    reloaders.add(call);
    return () => {
      reloaders.delete(call);
    };
  }, []);
}

type Options = {
  /** No volver a leer si lo guardado tiene menos de estos milisegundos. Por defecto se lee siempre al abrir. */
  maxAge?: number;
  /** Al cambiar de dirección, seguir mostrando lo anterior hasta que llegue lo nuevo. */
  keepPrevious?: boolean;
  /** Si cambia, se vuelve a leer. */
  reloadKey?: string;
};

/** Lee una ruta /api: muestra de una vez lo último que se supo y lo actualiza por detrás. Con url null no lee nada. */
export function useApi<T>(url: string | null, { maxAge = 0, keepPrevious = false, reloadKey }: Options = {}) {
  const entry = useSyncExternalStore(
    cache.subscribe,
    () => (url ? cache.get(url) : EMPTY),
    () => EMPTY,
  );
  useEffect(() => {
    if (url) cache.load(url, { maxAge });
  }, [url, maxAge, reloadKey]);
  useEffect(() => (url ? cache.retain(url) : undefined), [url]);
  /** Después de guardar un cambio: vuelve a leer. No falla; el problema queda en `error`. */
  const reload = useCallback(() => (url ? cache.load(url, { fresh: true }) : Promise.resolve()), [url]);

  const own = entry.data as T | undefined;
  const previous = useRef<T | undefined>(undefined);
  useEffect(() => {
    if (own !== undefined || !url) previous.current = own;
  }, [own, url]);
  const data = own ?? (keepPrevious && url && !entry.error ? previous.current : undefined);

  return {
    data,
    error: entry.error,
    /** Todavía no hay nada propio de esta dirección que mostrar. */
    loading: url !== null && own === undefined && !entry.error,
    /** Lo que se ve se está actualizando (o está por empezar). */
    refreshing: url !== null && (entry.loading || (entry.at === 0 && !entry.error)),
    reload,
  };
}
