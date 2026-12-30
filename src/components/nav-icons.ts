import { ArrowLeftRight, ChartColumn, ChartLine, ClipboardList, createLucideIcon, FileCheck, FileInput, FileText, Inbox, Landmark, LayoutDashboard, Package, Percent, Receipt, ScrollText, Send, Settings, ShieldCheck, Store, Tag, type LucideIcon } from "lucide-react";

/** Caja registradora (lucide no la trae), dibujada con su misma cuadrícula. */
const CashRegister = createLucideIcon("cash-register", [
  ["rect", { x: "3", y: "14", width: "18", height: "7", rx: "2", key: "base" }],
  ["path", { d: "M5 14l1.5-5h11L19 14", key: "teclado" }],
  ["path", { d: "M9 12h.01M12 12h.01M15 12h.01", key: "teclas" }],
  ["path", { d: "M12 9V7", key: "poste" }],
  ["rect", { x: "8", y: "3", width: "8", height: "4", rx: "1", key: "pantalla" }],
  ["path", { d: "M10 18h4", key: "gaveta" }],
]);

// Un icono por `id` de src/lib/navigation.ts (desplegables y opciones).
const ICONS: Record<string, LucideIcon> = {
  inicio: LayoutDashboard,
  cobrar: CashRegister,
  ajustes: Settings,
  transacciones: ArrowLeftRight,
  pedidos: ClipboardList,
  comprobantes: FileText,
  inventario: Package,
  catalogo: Tag,
  caja: ChartLine,
  gastos: Receipt,
  compras: FileInput,
  recibidos: Inbox,
  reportes: ChartColumn,
  impuestos: Percent,
  declaraciones: Landmark,
  "cierre-z": ScrollText,
  envios: Send,
  negocio: Store,
  certificacion: ShieldCheck,
  fiscal: FileCheck,
};

export function navIcon(id: string): LucideIcon {
  return ICONS[id] ?? FileText;
}
