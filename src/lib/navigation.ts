// Mapa de las secciones del panel: lo usan el menú, la barra inferior y el buscador de funciones.
// Solo hay entradas para pantallas que existen. Sin dependencias de React: los iconos los pone cada componente por `id`.

export type NavItem = {
  id: string;
  label: string;
  href: string;
  /** Solo dueño y administrador. */
  manager?: boolean;
  /** Otras palabras con las que la gente la busca. */
  keywords?: string;
  /** Pantallas o pestañas a las que se llega desde dentro: no salen en el menú, pero el buscador las encuentra. */
  inside?: NavItem[];
};
/** Opción que se despliega en el menú. */
export type NavGroup = { id: string; label: string; items: NavItem[] };
export type NavEntry = NavItem | NavGroup;

export const isGroup = (entry: NavEntry): entry is NavGroup => "items" in entry;

export const HOME: NavItem = { id: "inicio", label: "Inicio", href: "/dashboard", keywords: "resumen panel principal" };
export const CHARGE: NavItem = { id: "cobrar", label: "Cobrar", href: "/venta", keywords: "vender venta nueva factura caja mostrador" };

/** Lo del día a día, en el orden del menú. */
export const MAIN: NavEntry[] = [
  HOME,
  { id: "gastos", label: "Gastos", href: "/gastos", keywords: "gasto compras pagos egresos finanzas" },
  { id: "pedidos", label: "Pedidos", href: "/pedidos", keywords: "ordenes entregas delivery abonos me deben por cobrar" },
  { id: "catalogo", label: "Catálogo", href: "/catalogo", keywords: "productos precios recetas costos menu" },
  { id: "caja", label: "Flujo de caja", href: "/flujo-de-caja", keywords: "caja y turno abrir turno efectivo cuadre" },
  {
    id: "reportes",
    label: "Reportes",
    href: "/reporte",
    keywords: "cierre del dia cerrar turno utilidades ganancias",
    inside: [{ id: "transacciones", label: "Transacciones", href: "/transacciones", keywords: "historial ventas facturas recibos anular" }],
  },
];

export const OPERATIONS: NavEntry[] = [
  { id: "inventario", label: "Inventario", href: "/inventario", keywords: "insumos productos existencias stock entradas materia prima" },
  {
    id: "impuestos",
    label: "Impuestos",
    // Con la pestaña puesta: así también vuelve a la primera desde "Datos fiscales", que es la misma pantalla.
    href: "/impuestos#comprobantes",
    manager: true,
    keywords: "dgii itbis fiscal",
    inside: [
      { id: "comprobantes", label: "Comprobantes fiscales", href: "/impuestos#comprobantes", manager: true, keywords: "ncf e-cf factura nota credito debito dgii" },
      { id: "compras", label: "Compras con comprobante", href: "/impuestos#compras", manager: true, keywords: "606 proveedores ncf" },
      { id: "recibidos", label: "e-CF recibidos", href: "/impuestos#recibidos", manager: true, keywords: "facturas proveedores aprobar" },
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
  { id: "ajustes", label: "Ajustes", href: "/ajustes", keywords: "configuracion bancos categorias correo alertas apariencia" },
];

/** Sin lo que este usuario no puede abrir; un desplegable vacío desaparece. */
export function visibleEntries(entries: NavEntry[], canManage: boolean): NavEntry[] {
  const allowed = (i: NavItem) => canManage || !i.manager;
  return entries.flatMap((e): NavEntry[] => {
    if (!isGroup(e)) return allowed(e) ? [e] : [];
    const items = e.items.filter(allowed);
    return items.length > 0 ? [{ ...e, items }] : [];
  });
}

/** Cada dirección con la opción del menú que se marca al estar en ella. */
export const SCREENS: { id: string; href: string }[] = [CHARGE, ...MAIN, ...OPERATIONS].flatMap((e) =>
  isGroup(e) ? e.items.map(({ id, href }) => ({ id, href })) : [e, ...(e.inside ?? [])].map(({ href }) => ({ id: e.id, href })),
);

export type NavResult = NavItem & { group: string | null };

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** Buscador de funciones: sin acentos ni mayúsculas; primero lo que coincide en el nombre. Vacío: todo, en el orden del menú. */
export function searchFunctions(query: string, canManage: boolean): NavResult[] {
  const all: NavResult[] = [];
  for (const e of visibleEntries([...MAIN, ...OPERATIONS], canManage)) {
    if (!isGroup(e)) all.push({ ...e, group: null });
    for (const i of isGroup(e) ? e.items : (e.inside ?? [])) all.push({ ...i, group: e.label });
    if (e.id === HOME.id) all.push({ ...CHARGE, group: null });
  }
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return all;
  const label = (i: NavResult) => plain(i.label);
  const everything = (i: NavResult) => `${label(i)} ${plain(i.group ?? "")} ${plain(i.keywords ?? "")}`;
  const rank = (i: NavResult) => (words.every((w) => label(i).includes(w)) ? 0 : 1);
  return all.filter((i) => words.every((w) => everything(i).includes(w))).sort((a, b) => rank(a) - rank(b));
}
