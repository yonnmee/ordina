import { requireAdmin } from "@/lib/auth";
import { CATEGORY_TABLE, listCategories, parseKind } from "@/lib/categories";
import { slugify } from "@/lib/catalog";
import { getDb, isDuplicateKey } from "@/lib/db";
import { handleError, HttpError, readJson, text } from "@/lib/http";

type Ctx = { params: Promise<{ kind: string }> };

/** Categorías de productos (/api/categories/product) o de gastos (/api/categories/expense). ?active=1 para solo activas. */
export async function GET(request: Request, ctx: Ctx) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const kind = parseKind((await ctx.params).kind);
    if (!kind) throw new HttpError(404, "Tipo de categoría no válido.");
    const onlyActive = new URL(request.url).searchParams.get("active") === "1";
    return Response.json({ categories: await listCategories(await getDb(), kind, { onlyActive }) });
  } catch (error) {
    return handleError(error);
  }
}

/** Crea una categoría. Cuerpo: { name }. */
export async function POST(request: Request, ctx: Ctx) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const kind = parseKind((await ctx.params).kind);
    if (!kind) throw new HttpError(404, "Tipo de categoría no válido.");
    const name = text((await readJson(request)).name, "el nombre de la categoría", { max: 80 })!;
    const db = await getDb();
    const base = slugify(name).slice(0, 70);
    for (let attempt = 0; attempt < 5; attempt++) {
      const id = attempt === 0 ? base : `${base}-${crypto.randomUUID().slice(0, 6)}`;
      try {
        await db.query(`INSERT INTO ${CATEGORY_TABLE[kind]} (id, name) VALUES (?, ?)`, [id, name]);
        return Response.json({ category: { id, name, is_active: true, usage_count: 0 } }, { status: 201 });
      } catch (error) {
        if (isDuplicateKey(error, "name")) throw new HttpError(409, "Ya existe una categoría con ese nombre.");
        if (!isDuplicateKey(error)) throw error;
      }
    }
    throw new HttpError(409, "No se pudo crear la categoría. Prueba con otro nombre.");
  } catch (error) {
    return handleError(error);
  }
}
