"use client";

import { Camera, CircleCheck, FileUp, LoaderCircle } from "lucide-react";
import { useRef, useState } from "react";
import { Alert, Button } from "@/components/ui";
import { prepareScanFile, scanFileProblem } from "@/lib/image-prep";
import type { ScanTarget } from "@/lib/scan-types";

const HINT: Record<ScanTarget, string> = {
  catalog: "Toma una foto del menú, la lista de precios o la factura con los productos.",
  expense: "Toma una foto de la factura o el recibo del gasto.",
  inventory: "Toma una foto de la factura o el conduce de la compra.",
};

type Phase = "idle" | "uploading" | "done";

/** Formulario del teléfono: cámara o archivo → se sube → la computadora muestra los datos. */
export function PhoneUploadForm({ token, target, busyAtStart }: { token: string; target: ScanTarget; busyAtStart: boolean }) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>(busyAtStart ? "uploading" : "idle");
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function send(file: File | undefined) {
    if (!file) return;
    setError(null);
    setPhase("uploading");
    if (file.type.startsWith("image/")) setPreview(URL.createObjectURL(file));
    try {
      const prepared = await prepareScanFile(file);
      const problem = scanFileProblem(prepared);
      if (problem) throw new Error(problem);
      const form = new FormData();
      form.append("file", prepared);
      const response = await fetch(`/api/public/scans/${encodeURIComponent(token)}`, { method: "POST", body: form });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "No se pudo subir. Intenta de nuevo.");
      setPhase("done");
    } catch (e) {
      setError((e as Error).message);
      setPhase("idle");
    } finally {
      if (cameraRef.current) cameraRef.current.value = "";
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  if (phase === "done") {
    return (
      <div className="mt-6 flex flex-col items-center gap-3 text-center">
        <CircleCheck aria-hidden className="h-12 w-12 text-pos-ok" />
        <p className="text-lg font-semibold">¡Listo! Documento leído</p>
        <p className="text-sm text-pos-slate">Revisa los datos en la computadora y guárdalos allí. Ya puedes cerrar esta página.</p>
      </div>
    );
  }

  if (phase === "uploading") {
    return (
      <div role="status" className="mt-6 flex flex-col items-center gap-3 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview && <img src={preview} alt="" className="max-h-48 rounded-2xl border border-pos-edge object-contain" />}
        <LoaderCircle aria-hidden className="h-8 w-8 animate-spin text-pos-brand" />
        <p className="font-semibold">Ordina está leyendo tu documento…</p>
        <p className="text-[13px] text-pos-slate">No cierres esta página. Suele tardar entre 10 y 30 segundos.</p>
      </div>
    );
  }

  return (
    <div className="mt-5 flex flex-col gap-3">
      <p className="text-center text-sm text-pos-slate">{HINT[target]} Que se vea completa, derecha y con buena luz.</p>
      <Button size="lg" variant="primary" className="w-full" onClick={() => cameraRef.current?.click()}>
        <Camera aria-hidden /> Tomar foto
      </Button>
      <Button size="lg" variant="outline" className="w-full" onClick={() => fileRef.current?.click()}>
        <FileUp aria-hidden /> Elegir foto o PDF
      </Button>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Tomar foto" onChange={(e) => send(e.target.files?.[0])} />
      <input ref={fileRef} type="file" accept="image/*,application/pdf" className="sr-only" aria-label="Elegir foto o PDF" onChange={(e) => send(e.target.files?.[0])} />
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
