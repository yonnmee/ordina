/** Lo último que se supo de una ruta /api. Vive en la memoria de la pestaña: se borra al recargar, salir o iniciar sesión. */
export type Entry = {
  data: unknown;
  error: string | null;
  /** Hay una lectura en camino. */
  loading: boolean;
  /** Hora de la última lectura buena (0 = nunca). */
  at: number;
};

export const EMPTY: Entry = { data: undefined, error: null, loading: false, at: 0 };

/**
 * Guarda respuestas para mostrarlas al instante mientras se vuelven a leer. Nunca evita la lectura por sí sola:
 * quien muestra datos viejos siempre pide los nuevos, salvo que acepte una antigüedad con maxAge.
 */
export function createCache(fetcher: (url: string) => Promise<unknown>, now: () => number = Date.now) {
  const entries = new Map<string, Entry>();
  const inflight = new Map<string, Promise<void>>();
  const listeners = new Set<() => void>();
  const inUse = new Map<string, number>();

  const get = (url: string): Entry => entries.get(url) ?? EMPTY;
  const put = (url: string, patch: Partial<Entry>) => {
    entries.set(url, { ...get(url), ...patch });
    for (const notify of [...listeners]) notify();
  };

  /**
   * Lee la ruta. Si dos partes de la pantalla la piden a la vez, sale una sola solicitud.
   * fresh: true después de guardar algo; no se une a una lectura que salió antes del cambio, y la descarta.
   */
  function load(url: string, { fresh = false, maxAge = 0 }: { fresh?: boolean; maxAge?: number } = {}): Promise<void> {
    const current = inflight.get(url);
    if (!fresh && current) return current;
    const known = get(url);
    if (!fresh && !known.error && known.at > 0 && now() - known.at < maxAge) return Promise.resolve();
    const request: Promise<void> = fetcher(url).then(
      (data) => {
        if (inflight.get(url) !== request) return; // hubo una lectura más nueva
        inflight.delete(url);
        put(url, { data, error: null, loading: false, at: now() });
      },
      (error) => {
        if (inflight.get(url) !== request) return;
        inflight.delete(url);
        put(url, { error: error instanceof Error ? error.message : String(error), loading: false });
      },
    );
    inflight.set(url, request);
    put(url, { error: null, loading: true });
    return request;
  }

  /** Cambia lo guardado sin esperar al servidor. Una lectura que venía en camino se descarta: es de antes del cambio. */
  function update<T>(url: string, change: (data: T) => T) {
    const { data } = get(url);
    if (data === undefined) return;
    inflight.delete(url);
    put(url, { data: change(data as T), loading: false });
  }

  function subscribe(notify: () => void) {
    listeners.add(notify);
    return () => {
      listeners.delete(notify);
    };
  }

  /** Marca que una pantalla está mostrando la ruta. Devuelve cómo soltarla. */
  function retain(url: string) {
    inUse.set(url, (inUse.get(url) ?? 0) + 1);
    return () => {
      const left = (inUse.get(url) ?? 1) - 1;
      if (left > 0) inUse.set(url, left);
      else inUse.delete(url);
    };
  }

  /** "Actualizar": vuelve a leer lo que está en pantalla y da por viejo lo demás, que se leerá al volver a abrirlo. */
  function refresh(): Promise<void> {
    for (const [url, entry] of entries) if (!inUse.has(url)) entries.set(url, { ...entry, at: 0 });
    return Promise.all([...inUse.keys()].map((url) => load(url, { fresh: true }))).then(() => {});
  }

  return { get, load, update, subscribe, retain, refresh };
}
