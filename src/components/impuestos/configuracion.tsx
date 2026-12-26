"use client";

import { Ban, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { FiscalCustomer } from "@/lib/fiscal/customers";
import type { Sequence, SequenceState } from "@/lib/fiscal/ncfService";
import type { FiscalProfile } from "@/lib/fiscal/profile";
import { formatTaxId } from "@/lib/fiscal/tax-id";
import { CUSTOMER_TYPES, type CustomerType, type DgiiEnvironment, type FiscalMode, KINDS, type NcfSeries, needsExpiry, RECEIPT_KINDS, type ReceiptKind, type VoidCode } from "@/lib/fiscal/types";
import { formatDateTime } from "@/lib/time";
import { Alert, Badge, Button, Card, CardTitle, Empty, Field, Input, SearchInput, Segmented, Select } from "../ui";
import { Check, type FiscalSetup, FormDialog, isoToText, useLoad, VoidCodeSelect } from "./shared";

type Props = { setup: FiscalSetup; notify: (message: string) => void; refreshSetup: () => Promise<void> };

/** Datos fiscales, certificado digital, secuencias y clientes. */
export function Configuracion(props: Props) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
      <ProfileCard {...props} />
      {props.setup.profile && (
        <div className="flex min-w-0 flex-col gap-4">
          <SequencesCard {...props} />
          <CertificateCard {...props} />
          <CustomersCard {...props} />
        </div>
      )}
    </div>
  );
}

// ---------- Datos del negocio y modo ----------

const ENVIRONMENTS: { value: DgiiEnvironment; label: string }[] = [
  { value: "TesteCF", label: "Pruebas (TesteCF)" },
  { value: "CerteCF", label: "Certificación (CerteCF)" },
  { value: "Prod", label: "Producción" },
];

type ProfileForm = Record<"rnc" | "legal_name" | "trade_name" | "fiscal_address" | "province_code" | "municipality_code" | "phone" | "email" | "economic_activity", string> & {
  fiscal_mode: FiscalMode;
  dgii_environment: DgiiEnvironment;
  contingency_policy: FiscalProfile["contingency_policy"];
  auto_issue: boolean;
};
const toForm = (p: FiscalProfile | null): ProfileForm => ({
  fiscal_mode: p?.fiscal_mode ?? "TRADITIONAL",
  dgii_environment: p?.dgii_environment ?? "TesteCF",
  contingency_policy: p?.contingency_policy ?? "SERIE_B",
  auto_issue: p?.auto_issue ?? false,
  rnc: p ? formatTaxId(p.rnc) : "",
  legal_name: p?.legal_name ?? "",
  trade_name: p?.trade_name ?? "",
  fiscal_address: p?.fiscal_address ?? "",
  province_code: p?.province_code ?? "",
  municipality_code: p?.municipality_code ?? "",
  phone: p?.phone ?? "",
  email: p?.email ?? "",
  economic_activity: p?.economic_activity ?? "",
});

function ProfileCard({ setup, notify, refreshSetup }: Props) {
  const [form, setForm] = useState(() => toForm(setup.profile));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (change: Partial<ProfileForm>) => setForm({ ...form, ...change });
  const electronic = form.fiscal_mode === "ELECTRONIC";
  const input = (label: string, key: "rnc" | "legal_name" | "trade_name" | "fiscal_address" | "province_code" | "municipality_code" | "phone" | "email" | "economic_activity", max: number, extra?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <Field label={label}>{(id) => <Input id={id} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} maxLength={max} {...extra} />}</Field>
  );
  return (
    <Card className="min-w-0 self-start">
      <CardTitle>Datos fiscales</CardTitle>
      <form
        className="flex flex-col gap-4 p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api("/api/fiscal/profile", { method: "PUT", body: form });
            notify("Datos fiscales guardados");
            await refreshSetup();
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Modo de facturación" hint={electronic ? "Emite e-CF (serie E) firmados y enviados a la DGII." : "Emite NCF de serie B y se reporta con el 606, 607 y 608."}>
          {() => (
            <Segmented<FiscalMode>
              label="Modo de facturación"
              value={form.fiscal_mode}
              onChange={(fiscal_mode) => set({ fiscal_mode })}
              options={[
                { value: "TRADITIONAL", label: "Tradicional (B)" },
                { value: "ELECTRONIC", label: "Electrónico (E)" },
              ]}
            />
          )}
        </Field>
        {electronic && !setup.certificate?.is_valid && (
          <Alert>
            {setup.profile ? "Antes de pasar a electrónico, sube tu certificado digital en esta misma página." : "Guarda primero en modo tradicional; después podrás subir el certificado digital y pasar a electrónico."}
          </Alert>
        )}
        {electronic && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ambiente de la DGII" hint={form.dgii_environment === "Prod" ? "Los comprobantes tienen validez fiscal." : "Sin validez fiscal: solo para probar."}>
              {(id) => (
                <Select id={id} value={form.dgii_environment} onChange={(e) => set({ dgii_environment: e.target.value as DgiiEnvironment })}>
                  {ENVIRONMENTS.map((e) => (
                    <option key={e.value} value={e.value}>
                      {e.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Si no hay conexión con la DGII">
              {(id) => (
                <Select id={id} value={form.contingency_policy} onChange={(e) => set({ contingency_policy: e.target.value as ProfileForm["contingency_policy"] })}>
                  <option value="SERIE_B">Emitir serie B de contingencia</option>
                  <option value="OFFLINE_ECF">Emitir e-CF y enviarlo después</option>
                </Select>
              )}
            </Field>
          </div>
        )}
        <Check checked={form.auto_issue} onChange={(auto_issue) => set({ auto_issue })}>
          Dar comprobante en todas las ventas. <span className="text-pos-slate">Apagado, sale solo cuando se elige en Venta.</span>
        </Check>
        <div className="grid gap-4 sm:grid-cols-2">
          {input("RNC o cédula del negocio", "rnc", 13, { inputMode: "numeric" })}
          {input("Razón social", "legal_name", 150)}
          {input("Nombre comercial (opcional)", "trade_name", 150)}
          {input("Dirección fiscal", "fiscal_address", 100)}
          {input("Teléfono (opcional)", "phone", 20, { inputMode: "tel" })}
          {input("Correo (opcional)", "email", 80, { type: "email" })}
        </div>
        <details className="rounded-2xl border border-pos-edge px-4 py-3">
          <summary className="cursor-pointer text-sm font-medium">Datos opcionales del e-CF</summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {input("Código de provincia (6 dígitos)", "province_code", 6, { inputMode: "numeric" })}
            {input("Código de municipio (6 dígitos)", "municipality_code", 6, { inputMode: "numeric" })}
            {input("Actividad económica", "economic_activity", 100)}
          </div>
        </details>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" variant="primary" size="lg" disabled={busy}>
          {busy ? "Guardando…" : "Guardar datos fiscales"}
        </Button>
      </form>
    </Card>
  );
}

// ---------- Secuencias ----------

const STATE: Record<SequenceState, { label: string; tone: "ok" | "warn" | "danger" | "neutral" }> = {
  OK: { label: "Activa", tone: "ok" },
  LOW: { label: "Por agotarse", tone: "warn" },
  EXPIRING: { label: "Por vencer", tone: "warn" },
  EXPIRED: { label: "Vencida", tone: "danger" },
  EXHAUSTED: { label: "Agotada", tone: "danger" },
  INACTIVE: { label: "Desactivada", tone: "neutral" },
};

function SequencesCard({ setup, notify, refreshSetup }: Props) {
  const [adding, setAdding] = useState(false);
  const [voiding, setVoiding] = useState<Sequence | null>(null);
  const sequences = setup.sequences ?? [];
  async function change(work: () => Promise<unknown>, message: string) {
    try {
      await work();
      notify(message);
      await refreshSetup();
    } catch (e) {
      notify((e as Error).message);
    }
  }
  return (
    <Card className="min-w-0">
      <CardTitle
        action={
          <Button size="sm" variant="primary" onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Agregar
          </Button>
        }
      >
        Secuencias autorizadas
      </CardTitle>
      {sequences.length === 0 ? (
        <Empty>Agrega los rangos de comprobantes que te autorizó la DGII en la Oficina Virtual.</Empty>
      ) : (
        <ul className="divide-y divide-pos-line">
          {sequences.map((s) => {
            const usable = s.is_active && s.remaining > 0 && s.state !== "EXPIRED";
            return (
              <li key={s.id} className="px-5 py-3.5 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {s.series}
                      {s.doc_type} · {s.kind ? RECEIPT_KINDS[s.kind].label : "Otro"}
                    </p>
                    <p className="mt-0.5 text-[13px] text-pos-slate">
                      Del {s.range_from} al {s.range_to}
                      {s.expires_on ? ` · vence ${isoToText(s.expires_on)}` : ""}
                      {s.dgii_environment ? ` · ${s.dgii_environment}` : ""}
                    </p>
                    <p className="text-[13px] text-pos-slate">
                      Quedan <span className="font-semibold text-pos-ink">{s.remaining.toLocaleString("es-DO")}</span>
                      {s.next_ncf && ` · sigue el ${s.next_ncf}`}
                    </p>
                  </div>
                  <Badge tone={STATE[s.state].tone}>{STATE[s.state].label}</Badge>
                </div>
                <div className="mt-1 -ml-3 flex flex-wrap">
                  <Button size="sm" variant="ghost" onClick={() => change(() => api(`/api/fiscal/sequences/${s.id}`, { method: "PATCH", body: { is_active: !s.is_active } }), s.is_active ? "Secuencia desactivada" : "Secuencia activada")}>
                    {s.is_active ? "Desactivar" : "Activar"}
                  </Button>
                  {usable && (
                    <Button size="sm" variant="ghost" onClick={() => setVoiding(s)}>
                      <Ban aria-hidden /> Anular números
                    </Button>
                  )}
                  {s.next_number === s.range_from && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (window.confirm("¿Borrar esta secuencia? Todavía no se ha usado.")) change(() => api(`/api/fiscal/sequences/${s.id}`, { method: "DELETE" }), "Secuencia borrada");
                      }}
                    >
                      <Trash2 aria-hidden /> Borrar
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {adding && (
        <SequenceDialog
          mode={setup.profile!.fiscal_mode}
          onClose={() => setAdding(false)}
          onDone={async () => {
            setAdding(false);
            notify("Secuencia agregada");
            await refreshSetup();
          }}
        />
      )}
      {voiding && (
        <VoidNumbersDialog
          sequence={voiding}
          onClose={() => setVoiding(null)}
          onDone={async (message) => {
            setVoiding(null);
            notify(message);
            await refreshSetup();
          }}
        />
      )}
    </Card>
  );
}

function SequenceDialog({ mode, onClose, onDone }: { mode: FiscalMode; onClose: () => void; onDone: () => Promise<void> }) {
  const [series, setSeries] = useState<NcfSeries>(mode === "ELECTRONIC" ? "E" : "B");
  const [kind, setKind] = useState<ReceiptKind>("CONSUMO");
  const [values, setValues] = useState({ from: "", to: "", next: "", expires: "", alert: "50" });
  const integer = (text: string, field: string) => {
    if (!/^\d+$/.test(text.trim())) throw new Error(`${field}: escribe solo números, sin la letra ni el tipo.`);
    return Number(text);
  };
  const number = (label: string, key: "from" | "to" | "next" | "alert", hint?: string) => (
    <Field label={label} hint={hint}>
      {(id) => <Input id={id} inputMode="numeric" value={values[key]} onChange={(e) => setValues({ ...values, [key]: e.target.value })} maxLength={10} />}
    </Field>
  );
  return (
    <FormDialog
      title="Agregar secuencia"
      submitLabel="Agregar"
      onClose={onClose}
      onSubmit={async () => {
        await api("/api/fiscal/sequences", {
          body: {
            kind,
            series,
            range_from: integer(values.from, "Desde"),
            range_to: integer(values.to, "Hasta"),
            ...(values.next.trim() ? { next_number: integer(values.next, "Próximo número") } : {}),
            expires_on: values.expires || null,
            alert_threshold: integer(values.alert || "0", "Avisar cuando queden"),
          },
        });
        await onDone();
      }}
    >
      <Segmented<NcfSeries>
        label="Serie"
        value={series}
        onChange={setSeries}
        options={[
          { value: "B", label: "Serie B" },
          { value: "E", label: "Serie E" },
        ]}
      />
      <Field label="Tipo de comprobante">
        {(id) => (
          <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as ReceiptKind)}>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {series}
                {RECEIPT_KINDS[k][series]} · {RECEIPT_KINDS[k].label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        {number("Desde", "from")}
        {number("Hasta", "to")}
      </div>
      <Field label={needsExpiry(kind) ? "Fecha de vencimiento" : "Fecha de vencimiento (opcional)"}>
        {(id) => <Input id={id} type="date" value={values.expires} onChange={(e) => setValues({ ...values, expires: e.target.value })} />}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        {number("Próximo número", "next", "Vacío: empieza por el primero.")}
        {number("Avisar cuando queden", "alert")}
      </div>
    </FormDialog>
  );
}

function VoidNumbersDialog({ sequence: s, onClose, onDone }: { sequence: Sequence; onClose: () => void; onDone: (message: string) => Promise<void> }) {
  const [count, setCount] = useState("1");
  const [code, setCode] = useState<VoidCode>("08");
  return (
    <FormDialog
      title={`Anular números de ${s.series}${s.doc_type}`}
      submitLabel="Anular números"
      danger
      onClose={onClose}
      onSubmit={async () => {
        const n = Number(count);
        if (!Number.isSafeInteger(n) || n < 1) throw new Error("Escribe cuántos números anular.");
        const d = await api<{ from: string; to: string }>(`/api/fiscal/sequences/${s.id}/void`, { body: { count: n, void_code: code } });
        await onDone(d.from === d.to ? `${d.from} anulado` : `Anulados del ${d.from} al ${d.to}`);
      }}
    >
      <p className="text-sm text-pos-slate">
        Anula los próximos números sin usar, empezando por el {s.next_ncf}. No se puede deshacer. {s.series === "B" ? "Salen en el 608 de este mes." : "Se avisa a la DGII."}
      </p>
      <Field label="Cuántos números">{(id) => <Input id={id} inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} maxLength={4} />}</Field>
      <Field label="Motivo">{(id) => <VoidCodeSelect id={id} value={code} onChange={setCode} />}</Field>
    </FormDialog>
  );
}

// ---------- Certificado ----------

function CertificateCard({ setup, notify, refreshSetup }: Props) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const c = setup.certificate;
  return (
    <Card className="min-w-0">
      <CardTitle
        action={
          <Button size="sm" disabled={!setup.encryption_ready} onClick={() => setOpen(true)}>
            <Upload aria-hidden /> {c ? "Reemplazar" : "Subir"}
          </Button>
        }
      >
        Certificado digital
      </CardTitle>
      <div className="flex flex-col gap-3 p-5 text-sm">
        {c ? (
          <div>
            <p className="flex flex-wrap items-center gap-2">
              <span className="min-w-0 font-semibold break-words">{c.subject}</span>
              <Badge tone={!c.is_valid ? "danger" : c.days_left <= 30 ? "warn" : "ok"}>{c.is_valid ? "Vigente" : "Vencido"}</Badge>
            </p>
            <p className="mt-0.5 text-[13px] text-pos-slate">Vence el {formatDateTime(c.valid_to)}</p>
          </div>
        ) : (
          <p className="text-pos-slate">Solo hace falta para el modo electrónico. Es el archivo .p12 que te entrega la entidad certificadora.</p>
        )}
        {!setup.encryption_ready && <Alert>Para guardar el certificado de forma segura falta la variable FISCAL_ENCRYPTION_KEY en la configuración de Azure (32 caracteres o más).</Alert>}
      </div>
      {open && (
        <FormDialog
          title="Subir certificado digital"
          submitLabel="Subir"
          onClose={() => setOpen(false)}
          onSubmit={async () => {
            if (!file) throw new Error("Elige el archivo .p12 o .pfx.");
            const body = new FormData();
            body.append("file", file);
            body.append("password", password);
            await api("/api/fiscal/certificate", { body });
            setOpen(false);
            setFile(null);
            setPassword("");
            notify("Certificado guardado");
            await refreshSetup();
          }}
        >
          <Field label="Archivo del certificado">{(id) => <Input id={id} type="file" accept=".p12,.pfx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="py-2 file:mr-3 file:border-0 file:bg-transparent file:font-medium" />}</Field>
          <Field label="Contraseña del certificado" hint="Se usa una vez para abrirlo. No se guarda.">
            {(id) => <Input id={id} type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={200} />}
          </Field>
        </FormDialog>
      )}
    </Card>
  );
}

// ---------- Clientes ----------

type CustomerDraft = { tax_id: string; name: string; customer_type: CustomerType; itbis_exempt: boolean; verified_manually: boolean; isNew: boolean };
const NEW_CUSTOMER: CustomerDraft = { tax_id: "", name: "", customer_type: "CONTRIBUYENTE", itbis_exempt: false, verified_manually: false, isNew: true };

function CustomersCard({ notify }: Props) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const { data, error, reload } = useLoad<{ customers: FiscalCustomer[] }>(`/api/fiscal/customers?${new URLSearchParams({ q: query })}`);
  const [draft, setDraft] = useState<CustomerDraft | null>(null);
  async function remove(c: FiscalCustomer) {
    if (!window.confirm(`¿Quitar a ${c.name} de la lista? Sus comprobantes no cambian.`)) return;
    try {
      await api(`/api/fiscal/customers?id=${c.id}`, { method: "DELETE" });
      notify("Cliente quitado");
      await reload();
    } catch (e) {
      notify((e as Error).message);
    }
  }
  return (
    <Card className="min-w-0">
      <CardTitle
        action={
          <Button size="sm" onClick={() => setDraft(NEW_CUSTOMER)}>
            <Plus aria-hidden /> Agregar
          </Button>
        }
      >
        Clientes con RNC
      </CardTitle>
      <div className="flex flex-col gap-3 border-b border-pos-line p-4 sm:px-5">
        <p className="text-[13px] text-pos-slate">Aquí decides quién compra sin ITBIS. En Venta, el nombre se completa solo al escribir el RNC.</p>
        <SearchInput label="Buscar cliente" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {error ? (
        <div className="p-4">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : !data ? (
        <Empty>Cargando…</Empty>
      ) : data.customers.length === 0 ? (
        <Empty>{query ? "Ningún cliente coincide." : "Todavía no hay clientes guardados."}</Empty>
      ) : (
        <ul className="max-h-96 divide-y divide-pos-line overflow-y-auto">
          {data.customers.map((c) => (
            <li key={c.id} className="flex items-center gap-2 px-5 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium break-words">{c.name}</p>
                <p className="text-[13px] text-pos-slate">
                  {formatTaxId(c.tax_id)} · {CUSTOMER_TYPES[c.customer_type].label}
                  {c.itbis_exempt ? " · sin ITBIS" : ""}
                </p>
              </div>
              <Button size="sm" variant="ghost" aria-label={`Editar ${c.name}`} onClick={() => setDraft({ ...c, tax_id: formatTaxId(c.tax_id), isNew: false })}>
                <Pencil aria-hidden />
              </Button>
              <Button size="sm" variant="ghost" aria-label={`Quitar ${c.name}`} onClick={() => remove(c)}>
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {draft && (
        <FormDialog
          title={draft.isNew ? "Agregar cliente" : "Editar cliente"}
          submitLabel="Guardar"
          onClose={() => setDraft(null)}
          onSubmit={async () => {
            await api("/api/fiscal/customers", { method: "PUT", body: draft });
            setDraft(null);
            notify("Cliente guardado");
            await reload();
          }}
        >
          <Field label="RNC o cédula">{(id) => <Input id={id} inputMode="numeric" value={draft.tax_id} readOnly={!draft.isNew} onChange={(e) => setDraft({ ...draft, tax_id: e.target.value })} maxLength={13} />}</Field>
          <Field label="Nombre o razón social">{(id) => <Input id={id} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={150} />}</Field>
          <Field label="Tipo de cliente">
            {(id) => (
              <Select id={id} value={draft.customer_type} onChange={(e) => setDraft({ ...draft, customer_type: e.target.value as CustomerType })}>
                {(Object.keys(CUSTOMER_TYPES) as CustomerType[]).map((t) => (
                  <option key={t} value={t}>
                    {CUSTOMER_TYPES[t].label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {draft.customer_type === "REGIMEN_ESPECIAL" && <p className="text-sm text-pos-slate">Se le vende sin ITBIS. Guarda una copia de su carné o resolución de exención.</p>}
          {draft.customer_type === "GUBERNAMENTAL" && (
            <Check checked={draft.itbis_exempt} onChange={(itbis_exempt) => setDraft({ ...draft, itbis_exempt })}>
              Está exento de ITBIS
            </Check>
          )}
          <Check checked={draft.verified_manually} onChange={(verified_manually) => setDraft({ ...draft, verified_manually })}>
            Verificado en la página de la DGII. <span className="text-pos-slate">Márcalo solo si el sistema dice que el número no cuadra y ya lo confirmaste.</span>
          </Check>
        </FormDialog>
      )}
    </Card>
  );
}
