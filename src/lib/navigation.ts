// Mapa de las secciones del panel: lo usan el menú, la barra inferior, el buscador de funciones y "Lo que más usas".
// Solo hay entradas para pantallas que existen. Sin dependencias de React: los iconos los pone cada componente por `id`.

export type NavItem = {
  id: string;
  label: string;
  href: string;
  /** Solo dueño y administrador. */
  manager?: boolean;
  /** Otras palabras con las que la gente la busca. */
  keywords?: string;
};
export type NavGroup = { id: string; label: string; items: NavItem[] };

export const HOME: NavItem = { id: "inicio", label: "Inicio", href: "/dashboard", keywords: "resumen panel principal" };
export const CHARGE: NavItem = { id: "cobrar", label: "Cobrar", href: "/venta", keywords: "vender venta nueva factura caja mostrador" };
export const SETTINGS: NavItem = { id: "ajustes", label: "Ajustes", href: "/ajustes", keywords: "configuracion bancos categorias correo alertas apariencia" };

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "ventas",
    label: "Ventas",
    items: [
      { id: "transacciones", label: "Transacciones", href: "/transacciones", keywords: "historial ventas facturas recibos anular" },
      { id: "pedidos", label: "Pedidos", href: "/pedidos", keywords: "ordenes entregas delivery abonos me deben por cobrar" },
      { id: "comprobantes", label: "Comprobantes fiscales", href: "/impuestos#comprobantes", manager: true, keywords: "ncf e-cf factura nota credito debito dgii" },
    ],
  },
  {
    id: "inventario",
    label: "Inventario",
    items: [
      { id: "catalogo", label: "Productos", href: "/catalogo", keywords: "catalogo precios recetas costos menu" },
      { id: "insumos", label: "Insumos", href: "/inventario", keywords: "inventario existencias stock entradas materia prima" },
    ],
  },
  {
    id: "finanzas",
    label: "Finanzas",
    items: [
      { id: "caja", label: "Caja y turno", href: "/flujo-de-caja", keywords: "flujo de caja abrir turno efectivo cuadre" },
      { id: "gastos", label: "Gastos", href: "/gastos", keywords: "gasto compras pagos egresos" },
      { id: "compras", label: "Compras con comprobante", href: "/impuestos#compras", manager: true, keywords: "606 proveedores ncf" },
      { id: "recibidos", label: "e-CF recibidos", href: "/impuestos#recibidos", manager: true, keywords: "facturas proveedores aprobar" },
    ],
  },
  {
    id: "reportes",
    label: "Reportes e impuestos",
    items: [
      { id: "reporte", label: "Reportes", href: "/reporte", keywords: "cierre del dia cerrar turno utilidades ganancias" },
      { id: "declaraciones", label: "DGII: 606, 607, 608 e IT-1", href: "/impuestos#declaraciones", manager: true, keywords: "impuestos itbis declaraciones" },
      { id: "cierre-z", label: "Cierre Z", href: "/impuestos#cierre", manager: true, keywords: "fiscal diario" },
      { id: "envios", label: "Envíos a la DGII", href: "/impuestos#envios", manager: true, keywords: "e-cf contingencia cola" },
    ],
  },
  {
    id: "negocio",
    label: "Mi negocio",
    items: [
      { id: "certificacion", label: "Certificación DGII", href: "/certificacion", manager: true, keywords: "autorizacion emisor electronico e-cf pasos certificado digital" },
      { id: "fiscal", label: "Datos fiscales", href: "/impuestos#configuracion", manager: true, keywords: "rnc secuencias ncf certificado clientes con rnc" },
    ],
  },
];

/** Grupos sin lo que este usuario no puede abrir; un grupo vacío desaparece. */
export function visibleGroups(canManage: boolean): NavGroup[] {
  return NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => canManage || !i.manager) })).filter((g) => g.items.length > 0);
}

export type NavResult = NavItem & { group: string | null };

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Buscador de funciones: sin acentos ni mayúsculas; primero lo que coincide en el nombre. Vacío: todo, en el orden del menú. */
export function searchFunctions(query: string, canManage: boolean): NavResult[] {
  const all: NavResult[] = [HOME, CHARGE].map((i): NavResult => ({ ...i, group: null }));
  for (const g of visibleGroups(canManage)) for (const i of g.items) all.push({ ...i, group: g.label });
  all.push({ ...SETTINGS, group: null });
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return all;
  const label = (i: NavResult) => plain(i.label);
  const everything = (i: NavResult) => `${label(i)} ${plain(i.group ?? "")} ${plain(i.keywords ?? "")}`;
  const rank = (i: NavResult) => (words.every((w) => label(i).includes(w)) ? 0 : 1);
  return all.filter((i) => words.every((w) => everything(i).includes(w))).sort((a, b) => rank(a) - rank(b));
}
