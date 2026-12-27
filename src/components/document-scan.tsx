"use client";

import { FileUp, LoaderCircle, QrCode, RotateCw, ScanLine, Smartphone, Upload } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { prepareScanFile, scanFileProblem } from "@/lib/image-prep";
import type { ScanResult, ScanSessionState, ScanTarget } from "@/lib/scan-types";
import { Alert, Button, cx, Modal, Segmented } from "./ui";

/**
 * Lectura de documentos (OCR) para Catálogo, Gastos e Inventario:
 * - "Subir archivo": foto o PDF desde la computadora (arrastrar o elegir).
 * - "Desde el teléfono": un código QR abre un enlace de un solo uso para tomar la foto con el teléfono.
 * Ordina lee el documento con IA y entrega el resultado a la sección, que lo muestra para revisar antes de guardar.
 */

const COPY: Record<ScanTarget, { title: string; what: string }> = {
  catalog: { title: "Importar productos desde un documento", what: "un menú, una lista de precios o una factura" },
  expense: { title: "Registrar gasto desde una factura", what: "la factura o el recibo del gasto" },
  inventory: { title: "Registrar entradas desde una factura", what: "la factura o el conduce de la compra" },
};

/** Se pregunta una sola vez por página si el servidor tiene configurada la lectura (ANTHROPIC_API_KEY). */
let enabledPromise: Promise<boolean> | null = null;
export function useScanEnabled(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    enabledPromise ??= api<{ enabled: boolean }>("/api/scans")
      .then((d) => d.enabled)
      .catch(() => {
        enabledPromise = null;
        return false;
      });
    let alive = true;
    enabledPromise.then((v) => alive && setEnabled(v));
    return () => {
      alive = false;
    };
  }, []);
  return enabled;
}

/** Botón que abre la ventana de escaneo. No aparece si la lectura no está configurada en el servidor. */
export function ScanButton({
  target,
  onResult,
  label = "Escanear factura",
  size = "sm",
  variant = "outline",
  className,
}: {
  target: ScanTarget;
  onResult: (result: ScanResult) => void;
  label?: string;
  size?: "sm" | "md" | "lg";
  variant?: "primary" | "soft" | "outline" | "ghost";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const enabled = useScanEnabled();
  if (!enabled) return null;
  return (
    <>
      <Button type="button" size={size} variant={variant} onClick={() => setOpen(true)} className={className}>
        <ScanLine aria-hidden /> {label}
      </Button>
      <ScanDialog
        open={open}
        target={target}
        onClose={() => setOpen(false)}
        onResult={(r) => {
          setOpen(false);
          onResult(r);
        }}
      />
    </>
  );
}

type Mode = "file" | "phone";

export function ScanDialog({
  open,
  target,
  onClose,
  onResult,
}: {
  open: boolean;
  target: ScanTarget;
  onClose: () => void;
  onResult: (result: ScanResult) => void;
}) {
  const [mode, setMode] = useState<Mode>("file");
  useEffect(() => {
    if (open) setMode("file");
  }, [open]);
  const copy = COPY[target];
  return (
    <Modal open={open} title={copy.title} onClose={onClose} size="lg">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-pos-slate">
          Sube {copy.what}. Ordina lo lee y te muestra los datos para que los revises antes de guardar: no tienes que escribirlos a mano.
        </p>
        <Segmented<Mode>
          label="Cómo subir el documento"
          value={mode}
          onChange={setMode}
          options={[
            { value: "file", label: "Subir archivo" },
            { value: "phone", label: "Desde el teléfono" },
          ]}
        />
        {open && mode === "file" && <FileUpload target={target} onResult={onResult} />}
        {open && mode === "phone" && <PhoneUpload target={target} onResult={onResult} />}
      </div>
    </Modal>
  );
}

/** Sube un archivo a /api/scans y devuelve lo leído. */
async function uploadForScan(target: ScanTarget, file: File): Promise<ScanResult> {
  const prepared = await prepareScanFile(file);
  const problem = scanFileProblem(prepared);
  if (problem) throw new Error(problem);
  const form = new FormData();
  form.append("target", target);
  form.append("file", prepared);
  const response = await fetch("/api/scans", { method: "POST", body: form, cache: "no-store" });
  if (response.status === 401) {
    window.location.href = "/login";
    throw new Error("Sesión vencida.");
  }
  const data = (await response.json().catch(() => ({}))) as { result?: ScanResult; error?: string };
  if (!response.ok || !data.result) throw new Error(data.error ?? "No se pudo leer el documento.");
  return data.result;
}

function FileUpload({ target, onResult }: { target: ScanTarget; onResult: (r: ScanResult) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handle(file: File | undefined) {
    if (!file || busy) return;
    setError(null);
    setBusy(file.name);
    try {
      onResult(await uploadForScan(target, file));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  if (busy) return <Reading fileName={busy} />;

  return (
    <div className="flex flex-col gap-3">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handle(e.dataTransfer.files[0]);
        }}
        className={cx(
          "flex flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-10 text-center transition-colors",
          dragging ? "border-pos-brand bg-pos-brand-soft" : "border-pos-field bg-pos-soft",
        )}
      >
        <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-full bg-pos-brand-soft text-pos-brand">
          <FileUp className="h-5 w-5" />
        </span>
        <div>
          <p className="font-semibold text-pos-ink">Arrastra aquí una foto o un PDF</p>
          <p className="mt-0.5 text-[13px] text-pos-slate">JPG, PNG, WEBP o PDF · máximo 4 MB</p>
        </div>
        <Button type="button" variant="primary" onClick={() => inputRef.current?.click()}>
          <Upload aria-hidden /> Elegir archivo
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,application/pdf"
          className="sr-only"
          aria-label="Elegir foto o PDF"
          onChange={(e) => handle(e.target.files?.[0])}
        />
      </div>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}

function Reading({ fileName, text = "Ordina está leyendo tu documento…" }: { fileName?: string | null; text?: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 rounded-2xl bg-pos-soft px-6 py-12 text-center">
      <LoaderCircle aria-hidden className="h-8 w-8 animate-spin text-pos-brand" />
      <p className="font-semibold text-pos-ink">{text}</p>
      <p className="text-[13px] text-pos-slate">{fileName ? `${fileName} · ` : ""}Suele tardar entre 10 y 30 segundos.</p>
    </div>
  );
}

type PhoneSession = { id: string; url: string; qr_svg: string; expires_at: string; lan: boolean };

function PhoneUpload({ target, onResult }: { target: ScanTarget; onResult: (r: ScanResult) => void }) {
  const [session, setSession] = useState<PhoneSession | null>(null);
  const [state, setState] = useState<ScanSessionState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const delivered = useRef(false);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const start = useCallback(async () => {
    setError(null);
    setState(null);
    setSession(null);
    delivered.current = false;
    try {
      setSession(await api<PhoneSession>("/api/scans/sessions", { body: { target } }));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [target]);

  useEffect(() => {
    start();
  }, [start]);

  // Al cerrar la ventana sin terminar, el enlace deja de servir.
  useEffect(() => {
    if (!session) return;
    const id = session.id;
    return () => {
      if (!delivered.current) fetch(`/api/scans/sessions/${id}`, { method: "DELETE" }).catch(() => {});
    };
  }, [session]);

  // Consulta el estado cada 2 segundos hasta que llegue el resultado o venza.
  useEffect(() => {
    if (!session) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const s = await api<ScanSessionState>(`/api/scans/sessions/${session.id}`);
        if (stop) return;
        setState(s);
        if (s.status === "done" && s.result && !delivered.current) {
          delivered.current = true;
          await fetch(`/api/scans/sessions/${session.id}`, { method: "DELETE" }).catch(() => {});
          onResultRef.current(s.result);
          return;
        }
        if (s.status === "expired") return;
      } catch {
        // sin conexión por un momento: se reintenta
      }
      if (!stop) timer = setTimeout(tick, 2000);
    };
    timer = setTimeout(tick, 1500);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [session]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (error) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Alert tone="error">{error}</Alert>
        <Button size="sm" onClick={start}>
          <RotateCw aria-hidden /> Reintentar
        </Button>
      </div>
    );
  }
  if (!session) return <Reading text="Generando código QR…" />;
  if (state?.status === "processing") return <Reading fileName={state.file_name} text="Recibimos la foto. Ordina la está leyendo…" />;

  const remaining = Math.max(0, Math.floor((new Date(session.expires_at).getTime() - now) / 1000));
  const expired = state?.status === "expired" || remaining === 0;

  return (
    <div className="grid gap-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
      <div className={cx("relative mx-auto w-52 rounded-2xl border border-pos-edge bg-white p-3", expired && "opacity-30")}>
        {/* SVG generado en el servidor por la librería qrcode a partir de la URL (sin contenido del usuario). */}
        <div aria-label="Código QR para subir el documento desde el teléfono" role="img" className="[&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: session.qr_svg }} />
      </div>
      <div className="flex flex-col gap-3 text-sm">
        <ol className="flex flex-col gap-2 text-pos-ink">
          <li className="flex gap-2">
            <Step n={1} /> Abre la cámara del teléfono y apunta al código.
          </li>
          <li className="flex gap-2">
            <Step n={2} /> Toca el enlace y toma la foto de la factura (o elige un PDF).
          </li>
          <li className="flex gap-2">
            <Step n={3} /> Los datos aparecerán aquí solos para que los revises.
          </li>
        </ol>
        {state?.status === "failed" && state.error && <Alert tone="error">{state.error} Puedes volver a intentarlo desde el teléfono.</Alert>}
        {expired ? (
          <div className="flex flex-col items-start gap-2">
            <p className="text-pos-slate">El código venció.</p>
            <Button size="sm" variant="primary" onClick={start}>
              <QrCode aria-hidden /> Generar otro código
            </Button>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-[13px] text-pos-slate">
            <Smartphone aria-hidden className="h-4 w-4" /> Esperando la foto · vence en {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, "0")}
          </p>
        )}
        {session.lan && (
          <p className="rounded-xl bg-pos-amber-soft px-3 py-2 text-[12px] text-pos-amber-ink">
            Modo local: el teléfono debe estar en la misma red Wi-Fi que esta computadora.
          </p>
        )}
        <p className="truncate text-[12px] text-pos-muted" title={session.url}>
          {session.url.replace(/\/subir\/.+$/, "/subir/…")}
        </p>
      </div>
    </div>
  );
}

function Step({ n }: { n: number }) {
  return (
    <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-pos-brand-soft text-[11px] font-bold text-pos-brand">
      {n}
    </span>
  );
}

/** Avisos de la lectura (partes borrosas, montos dudosos) para mostrar en la revisión. */
export function ScanWarnings({ warnings }: { warnings: string[] }) {
  if (!warnings.length) return null;
  return (
    <div className="rounded-2xl bg-pos-amber-soft px-4 py-3 text-[13px] text-pos-amber-ink">
      <p className="font-semibold">Revisa con cuidado:</p>
      <ul className="mt-1 list-disc pl-5">
        {warnings.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </div>
  );
}
