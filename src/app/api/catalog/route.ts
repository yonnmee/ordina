import { requireAdmin } from "@/lib/auth";
import { getCategory } from "@/lib/categories";
import { getDb, isDuplicateKey } from "@/lib/db";
import { listCatalog, slugify } from "@/lib/catalog";
import { handleError, HttpError, readJson, text } from "@/lib/http";
import { isCents } from "@/lib/money";

/** Catálogo completo (?active=1 para solo los activos). */
export async function GET(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const onlyActive = new URL(request.url).searchParams.get("active") === "1";
    return Response.json({ items: await listCatalog((await getDb()), { onlyActive }) });
  } catch (error) {
    return handleError(error, "GET /api/catalog");
  }
}

/** Crea un producto. El id se forma con el nombre. */
export async function POST(request: Request) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const body = await readJson(request);
    const name = text(body.name, "el nombre", { max: 150 })!;
    const category = text(body.category, "la categoría", { max: 80 })!;
    if (!isCents(body.price_cents)) throw new HttpError(400, "El precio no es válido.");
    const isActive = body.is_active === undefined ? true : body.is_active === true;
    const base = slugify(name);
    const db = await getDb();
    const cat = await getCategory(db, "product", category);
    if (!cat || !cat.is_active) throw new HttpError(400, "Elige una categoría activa.");
    for (let attempt = 0; attempt < 5; attempt++) {
      const id = attempt === 0 ? base : `${base}-${crypto.randomUUID().slice(0, 6)}`;
      try {
        await db.query(
          `INSERT INTO catalog_items (id, name, category, price_cents, is_active) VALUES (?, ?, ?, ?, ?)`,
          [id, name, category, body.price_cents, isActive],
        );
        return Response.json({ id }, { status: 201 });
      } catch (error) {
        if (!isDuplicateKey(error)) throw error;
      }
    }
    throw new HttpError(409, "No se pudo crear el producto. Intenta con otro nombre.");
  } catch (error) {
    return handleError(error, "POST /api/catalog");
  }
}
