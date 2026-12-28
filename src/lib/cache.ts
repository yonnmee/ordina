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

  return { get, load, update, subscribe };
}
