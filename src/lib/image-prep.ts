"use client";

import { SCAN_MAX_BYTES } from "./scan-types";

/**
 * Prepara una foto antes de subirla: la achica (lado mayor 2200 px) y la pasa a JPEG.
 * Así una foto de 8 MB del teléfono queda en ~0.5 MB, entra en el límite del servidor y se lee igual de bien.
 * Los PDF se suben tal cual. Si el navegador no puede abrir la imagen (por ejemplo HEIC en Windows), va sin cambios.
 */
const MAX_SIDE = 2200;

export async function prepareScanFile(file: File): Promise<File> {
  if (file.type === "application/pdf") return file;
  if (!file.type.startsWith("image/")) return file;
  if (file.size < 900_000 && ["image/jpeg", "image/png", "image/webp"].includes(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    for (const quality of [0.85, 0.7, 0.55]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= SCAN_MAX_BYTES) {
        const base = file.name.replace(/\.[^.]+$/, "") || "documento";
        return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
      }
    }
  } catch {
    // El navegador no sabe abrir este formato: se sube como vino y el servidor decide.
  }
  return file;
}

/** Revisión rápida antes de subir, con el mismo mensaje que daría el servidor. */
export function scanFileProblem(file: File): string | null {
  const okType = file.type === "application/pdf" || file.type.startsWith("image/");
  if (!okType) return "Formato no compatible. Sube una foto (JPG, PNG, WEBP) o un PDF.";
  if (file.size > SCAN_MAX_BYTES) return "El archivo pesa más de 4 MB. Toma la foto de nuevo o sube un PDF más liviano.";
  return null;
}
