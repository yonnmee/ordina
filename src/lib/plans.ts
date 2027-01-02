import { formatRD } from "./money";

/**
 * Planes que muestra la página de entrada. Único lugar donde están los nombres, los precios y lo que cubre cada uno.
 *
 * Fijados por el dueño el 2 de enero de 2027. La app no cobra en línea ni limita funciones por plan.
 */
export type Plan = {
  name: "Básico" | "Independiente" | "Empresa" | "A la medida";
  tag: string;
  audience: string;
  /** Precio al mes en centavos de peso dominicano; null = se cotiza. */
  monthly_cents: number | null;
  includes: PlanItem[];
  action: string;
  recommended?: boolean;
};

/** `soon`: todavía no existe en Ordina y se muestra como «Próximamente». */
export type PlanItem = { text: string; soon?: string | true };

export const PLANS: Plan[] = [
  {
    name: "Básico",
    tag: "Emprendedores",
    audience: "Negocios pequeños administrados por una sola persona.",
    monthly_cents: 90_000,
    includes: [{ text: "1 usuario administrador" }, { text: "Registro de ventas y gastos" }, { text: "Cierre de caja diario" }, { text: "Catálogo de productos" }, { text: "Reportes básicos" }],
    action: "Elegir Básico",
  },
  {
    name: "Independiente",
    tag: "Profesionales",
    audience: "Profesionales y técnicos que trabajan de manera independiente.",
    monthly_cents: 120_000,
    includes: [
      { text: "Facturación rápida desde celular o PC" },
      { text: "Emisión de comprobantes fiscales NCF", soon: "e-CF" },
      { text: "Control de ingresos y gastos deducibles" },
      { text: "Envío de recibos por WhatsApp/Email" },
    ],
    action: "Elegir Independiente",
  },
  {
    name: "Empresa",
    tag: "Más elegido",
    audience: "Micro empresas que sí necesitan manejar diferentes turnos de caja.",
    monthly_cents: 350_000,
    includes: [
      { text: "Múltiples usuarios y cajeros con permisos" },
      { text: "Apertura y cierre por turnos independientes" },
      { text: "Auditoría de anulaciones" },
      { text: "Control de inventario" },
      { text: "Reportes fiscales DGII completos" },
    ],
    action: "Probar Empresa",
    recommended: true,
  },
  {
    name: "A la medida",
    tag: "Personalizado",
    audience: "Hecho para ti según tu necesidad y las funciones necesarias para tu negocio.",
    monthly_cents: null,
    includes: [
      { text: "Desarrollo de módulos específicos" },
      { text: "Múltiples sucursales", soon: true },
      { text: "Integraciones API/webhooks personalizadas" },
      { text: "Catálogo web a medida" },
      { text: "Soporte prioritario dedicado" },
    ],
    action: "Cotizar a la medida",
  },
];

/** Cobertura: una celda por plan, en el orden de PLANS. `strong` va en negrita y `rest` después. */
export type CoverageCell = { strong?: string; rest?: string; soon?: string };
export const COVERAGE: { feature: string; soon?: true; cells: CoverageCell[] }[] = [
  {
    feature: "Usuarios incluidos",
    cells: [
      { strong: "1 usuario", rest: " (dueño o administrador)" },
      { strong: "1 usuario", rest: " (profesional)" },
      { strong: "Hasta 5 usuarios", rest: " (1 administrador y 4 cajeros u operadores)" },
      { strong: "Ilimitados", rest: " o según necesidad" },
    ],
  },
  {
    feature: "Cajas y turnos",
    cells: [
      { strong: "1 caja", rest: ", cierre diario único" },
      { strong: "1 caja", rest: ", registro por servicio o factura" },
      { strong: "Múltiples turnos por día", rest: ", apertura y cierre por cajero.", soon: "Cierre ciego" },
      { strong: "Multi-caja", rest: ".", soon: "Multi-sucursal" },
    ],
  },
  {
    feature: "Comprobantes fiscales NCF",
    cells: [
      { rest: "Recibos internos" },
      { strong: "Incluido", rest: ", con reportes 606 y 607" },
      { strong: "Incluido", rest: ", con reportes 606, 607 y 608" },
      { strong: "Incluido", rest: ", más integración contable avanzada" },
    ],
  },
  {
    feature: "Factura electrónica e-CF",
    soon: true,
    cells: [{ rest: "Adicional opcional" }, { strong: "Incluido" }, { strong: "Incluido" }, { strong: "Incluido" }],
  },
  {
    feature: "Catálogo de productos y servicios",
    cells: [
      { strong: "Hasta 150 ítems" },
      { strong: "Hasta 300 servicios o ítems" },
      { strong: "Ilimitado", rest: ", con control de inventario" },
      { strong: "Ilimitado", rest: ", con recetas, insumos o variantes" },
    ],
  },
  {
    feature: "Control de gastos",
    cells: [
      { rest: "Registro manual básico" },
      { strong: "Escaneo OCR con IA", rest: " (hasta 50 al mes) y registro manual" },
      { strong: "Escaneo OCR con IA", rest: " (hasta 200 al mes) y registro manual" },
      { strong: "Ilimitado", rest: ", con aprobación por roles" },
    ],
  },
  {
    feature: "Soporte",
    cells: [{ rest: "WhatsApp y correo" }, { rest: "WhatsApp prioritario" }, { rest: "WhatsApp prioritario y capacitación de equipo" }, { rest: "Soporte dedicado y canal directo" }],
  },
];

/** "RD$ 1,200": los precios de los planes son pesos cerrados. */
export const planPrice = (cents: number) => formatRD(cents, "RD$").replace(/\.00$/, "");
