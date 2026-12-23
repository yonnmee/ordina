"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { CHANNEL_LABEL, type Channel } from "@/lib/labels";
import { useBusiness } from "./business-context";
import { Alert, Button, Card, CardTitle, Field, Input, Textarea, useToast } from "./ui";

/** AJUSTES · datos del negocio: nombre, teléfono, dirección, moneda, canales de venta y pie de recibo. */
export function BusinessSettings() {
  const router = useRouter();
  const toast = useToast();
  const { business, channels, receiptFooter } = useBusiness();
  const [name, setName] = useState(business.name);
  const [phone, setPhone] = useState(business.phone ?? "");
  const [address, setAddress] = useState(business.address ?? "");
  const [currency, setCurrency] = useState(business.currency_symbol);
  const [whatsapp, setWhatsapp] = useState(channels.includes("whatsapp"));
  const [footer, setFooter] = useState(receiptFooter ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Card>
      <CardTitle>Mi negocio</CardTitle>
      <form
        className="flex flex-col gap-4 p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          if (!name.trim()) return setError("Escribe el nombre del negocio.");
          if (!currency.trim()) return setError("Escribe el símbolo de la moneda (por ejemplo RD$).");
          setBusy(true);
          try {
            await api("/api/business", { method: "PUT", body: { name: name.trim(), phone: phone.trim(), address: address.trim(), currency_symbol: currency.trim() } });
            const active: Channel[] = ["counter", ...(whatsapp ? (["whatsapp"] as Channel[]) : [])];
            await api("/api/settings", { method: "PUT", body: { active_channels: active, receipt_footer: footer.trim() } });
            toast.show("Datos guardados");
            router.refresh(); // el nombre, la moneda y los canales se recargan en toda la pantalla
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Nombre del negocio">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Teléfono (opcional)">
            {(id) => <Input id={id} type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} />}
          </Field>
          <Field label="Moneda" hint="Símbolo que se muestra en los montos.">
            {(id) => <Input id={id} value={currency} onChange={(e) => setCurrency(e.target.value)} maxLength={8} />}
          </Field>
        </div>
        <Field label="Dirección (opcional)">{(id) => <Input id={id} value={address} onChange={(e) => setAddress(e.target.value)} maxLength={255} />}</Field>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-xs font-medium text-pos-slate">Canales de venta</legend>
          <label className="flex items-center gap-2 text-sm text-pos-slate">
            <input type="checkbox" checked disabled className="accent-pos-header" />
            {CHANNEL_LABEL.counter} (siempre activo)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={whatsapp} onChange={(e) => setWhatsapp(e.target.checked)} className="accent-pos-header" />
            {CHANNEL_LABEL.whatsapp}
          </label>
          {channels.includes("app") && <p className="text-xs text-pos-slate">Pedidos web: activo (llave en “Pedidos web”).</p>}
        </fieldset>
        <Field label="Pie de recibos y reportes impresos (opcional)">
          {(id) => <Textarea id={id} value={footer} onChange={(e) => setFooter(e.target.value)} maxLength={300} placeholder="Gracias por su compra" />}
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? "Guardando…" : "Guardar datos del negocio"}
        </Button>
      </form>
      {toast.node}
    </Card>
  );
}
