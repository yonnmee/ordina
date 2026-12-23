import { listCatalog } from "@/lib/catalog";
import { getDb } from "@/lib/db";
import { handleError } from "@/lib/http";
import { resolveWebhookBusiness } from "@/lib/web-orders";

/**
 * Catálogo del negocio dueño de la llave, para su sitio o app web: productos activos con categoría y precio en centavos.
 * Solo servidor a servidor, con los headers x-ordina-api-key y x-orders-webhook-secret (AJUSTES → Pedidos web).
 * El negocio sale de la llave, nunca de la URL.
 */
export async function GET(request: Request) {
  try {
    const businessId = await resolveWebhookBusiness(request);
    if (!businessId) return Response.json({ error: "No autorizado." }, { status: 401 });
    const items = await listCatalog(await getDb(), businessId, { onlyActive: true });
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
