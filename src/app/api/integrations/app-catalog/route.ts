import { listCatalog } from "@/lib/catalog";
import { getDb } from "@/lib/db";
import { handleError } from "@/lib/http";
import { webOrdersSecretMatches } from "@/lib/web-orders";

/**
 * Catálogo para la app web de Sandra Empanadas: productos activos con su categoría y precio en centavos.
 * Solo servidor a servidor, con el mismo header x-orders-webhook-secret que los pedidos.
 * La app lo usa para que su menú tenga los mismos productos y precios que Ordina.
 */
export async function GET(request: Request) {
  try {
    if (!webOrdersSecretMatches(request)) return Response.json({ error: "No autorizado." }, { status: 401 });
    const items = await listCatalog(await getDb(), { onlyActive: true });
    return Response.json(
      {
        items: items.map((i) => ({
          id: i.id,
          name: i.name,
          category: i.category,
          category_name: i.category_name,
          price_cents: i.price_cents,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return handleError(error, "GET /api/integrations/app-catalog");
  }
}
