import { formatRD } from "./money";

/**
 * Planes que muestra la página de entrada. Único lugar donde están los precios.
 *
 * Precios fijados por el dueño el 27 de diciembre de 2026. La app no cobra en línea ni limita funciones por plan.
 */
export type Plan = {
  name: string;
  audience: string;
  /** Precio al mes en centavos de peso dominicano, sin ITBIS. */
  monthly_cents: number;
  /** Lo que agrega este plan sobre el anterior (el primero lista todo lo suyo). */
  includes: string[];
  recommended?: boolean;
};

export const PLANS: Plan[] = [
  {
    name: "Esencial",
    audience: "Para empezar a vender y cuadrar la caja.",
    monthly_cents: 80_000,
    includes: ["Ventas en mostrador", "Catálogo de productos", "Registro de gastos", "Turnos y cierre de caja", "Transacciones y reportes"],
  },
  {
    name: "Negocio",
    audience: "Para negocios que toman pedidos y manejan inventario.",
    monthly_cents: 150_000,
    includes: ["Pedidos con entrega", "Inventario con aviso de stock bajo", "Pedidos de tu página web", "Subir fotos o PDF para cargar catálogo, gastos e inventario"],
    recommended: true,
  },
  {
    name: "Fiscal",
    audience: "Para negocios que entregan comprobante y reportan a la DGII.",
    monthly_cents: 250_000,
    includes: ["Comprobantes fiscales NCF", "Compras con comprobante", "Reportes 606, 607 y 608", "Apoyo para el IT-1", "Cierre Z"],
  },
];

/** "RD$ 1,500": los precios de los planes son pesos cerrados. */
export const planPrice = (plan: Plan) => formatRD(plan.monthly_cents, "RD$").replace(/\.00$/, "");
