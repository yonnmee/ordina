"use client";

import { MessageCircle, Printer, ReceiptText } from "lucide-react";
import { useEffect, useState } from "react";
import { whatsappLink, whatsappNumber } from "@/lib/sale-receipt";
import { FileLink } from "./impuestos/shared";
import { Alert, cx, Field, Input, linkButtonClass, Modal } from "./ui";
import { useApi } from "./use-api";

type ReceiptInfo = { text: string; phone: string | null; total_cents: number; fiscal: { id: string; ncf: string } | null };

/** "Recibo": abre el recibo de una venta para imprimirlo o mandarlo por WhatsApp. */
export function ReceiptButton({ saleId, className, label = "Recibo" }: { saleId: string; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cx("-my-1 inline-flex min-h-8 items-center gap-1 text-xs font-medium text-pos-link underline-offset-2 hover:underline", className)}
      >
        <ReceiptText aria-hidden className="h-3.5 w-3.5 shrink-0" /> {label}
      </button>
      {open && <ReceiptDialog saleId={saleId} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Aviso después de cobrar sin comprobante fiscal. */
export function ReceiptNotice({ saleId }: { saleId: string }) {
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-pos-ok-soft px-4 py-3 text-sm text-pos-ok-ink">
      <span>Venta registrada</span>
      <ReceiptButton saleId={saleId} label="Dar recibo" className="text-sm font-semibold text-pos-ok-ink underline" />
    </div>
  );
}

function ReceiptDialog({ saleId, onClose }: { saleId: string; onClose: () => void }) {
  const { data, error } = useApi<ReceiptInfo>(`/api/sales/${saleId}/receipt?format=json`);
  const [phone, setPhone] = useState<string | null>(null);
  useEffect(() => {
    if (data) setPhone((prev) => prev ?? data.phone ?? "");
  }, [data]);
  const typed = (phone ?? "").trim();
  const number = whatsappNumber(typed);
  const badPhone = typed !== "" && !number;
  const base = data?.fiscal ? `/api/fiscal/receipts/${data.fiscal.id}/ticket` : `/api/sales/${saleId}/receipt`;

  return (
    <Modal open title="Recibo de la venta" onClose={onClose}>
      {error && <Alert tone="error">{error}</Alert>}
      {!data && !error && <p className="py-6 text-center text-sm text-pos-slate">Cargando recibo…</p>}
      {data && (
        <div className="flex flex-col gap-4">
          {data.fiscal && <Alert>Esta venta tiene el comprobante fiscal {data.fiscal.ncf}. Al imprimir sale el comprobante.</Alert>}
          <pre className="max-h-64 overflow-y-auto rounded-2xl bg-pos-soft p-4 font-sans text-[13px] leading-relaxed break-words whitespace-pre-wrap text-pos-ink">{data.text.replace(/^[*_](.*)[*_]$/gm, "$1")}</pre>
          <div className="grid grid-cols-2 gap-2">
            <FileLink print href={`${base}?print=1`}>
              <Printer aria-hidden /> Imprimir
            </FileLink>
            <FileLink print href={`${base}?format=pdf`}>
              Ver PDF
            </FileLink>
          </div>
          <Field label="WhatsApp del cliente (opcional)" hint={badPhone ? "Escribe el número completo, por ejemplo 809-000-0000." : "Si lo dejas vacío, eliges el contacto en WhatsApp."}>
            {(id) => <Input id={id} type="tel" inputMode="tel" value={phone ?? ""} onChange={(e) => setPhone(e.target.value)} maxLength={30} placeholder="809-000-0000" />}
          </Field>
          <a
            href={badPhone ? undefined : whatsappLink(number, data.text)}
            aria-disabled={badPhone}
            target="_blank"
            rel="noopener noreferrer"
            className={cx(linkButtonClass, badPhone && "pointer-events-none opacity-50")}
          >
            <MessageCircle aria-hidden className="h-4 w-4" /> Abrir en WhatsApp
          </a>
        </div>
      )}
    </Modal>
  );
}
