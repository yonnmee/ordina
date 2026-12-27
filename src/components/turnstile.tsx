"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { HumanAction } from "@/lib/turnstile";
import { Alert } from "./ui";

type TurnstileApi = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string | undefined;
  remove: (widgetId: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<TurnstileApi> | null = null;

/** Carga el script de Cloudflare una sola vez. Si falla, la próxima vez se intenta de nuevo. */
function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      loading = null;
      script.remove();
      reject(new Error("No cargó Turnstile"));
    };
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return loading;
}

function Widget({ siteKey, action, onToken }: { siteKey: string; action: HumanAction; onToken: (token: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let widgetId: string | undefined;
    let gone = false;
    loadTurnstile().then(
      (turnstile) => {
        if (gone || !box.current) return;
        widgetId = turnstile.render(box.current, {
          sitekey: siteKey,
          action,
          language: "es",
          theme: "light",
          // "flexible" mide 300 px como mínimo: en pantallas muy angostas se saldría de la tarjeta.
          size: box.current.clientWidth < 300 ? "compact" : "flexible",
          callback: (token: string) => {
            setFailed(false);
            onToken(token);
          },
          "expired-callback": () => onToken(null),
          "error-callback": () => {
            onToken(null);
            setFailed(true);
            return true;
          },
        });
      },
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
      if (widgetId) window.turnstile?.remove(widgetId);
    };
  }, [siteKey, action, onToken]);

  return (
    <div className="flex flex-col gap-2">
      <div ref={box} className="min-h-[65px]" />
      {failed && <Alert tone="error">No cargó la verificación de seguridad. Revisa tu conexión, desactiva el bloqueador de anuncios y recarga la página.</Alert>}
    </div>
  );
}

/**
 * Verificación de Cloudflare para un formulario. `siteKey` null = apagada (no muestra nada y `ready` es true).
 * El token sirve una sola vez: después de cada envío que no termina en otra página hay que llamar a `reset`.
 */
export function useTurnstile(siteKey: string | null, action: HumanAction): { token: string | null; ready: boolean; reset: () => void; widget: ReactNode } {
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  return {
    token,
    ready: !siteKey || !!token,
    reset: () => {
      setToken(null);
      setRound((n) => n + 1);
    },
    widget: siteKey ? <Widget key={round} siteKey={siteKey} action={action} onToken={setToken} /> : null,
  };
}
