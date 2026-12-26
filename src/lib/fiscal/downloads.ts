import "server-only";
import { type Block, renderHtml, renderPdf } from "./documents";

const safeName = (name: string) => name.replace(/[^\w.-]/g, "_");

export function download(body: BodyInit | Uint8Array, fileName: string, type: string, { inline = false } = {}): Response {
  return new Response(body as BodyInit, {
    headers: {
      "content-type": type,
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${safeName(fileName)}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

/** Ticket de 80 mm en HTML o, con ?format=pdf, en PDF. */
export async function printable(request: Request, name: string, blocks: Block[]): Promise<Response> {
  const params = new URL(request.url).searchParams;
  if (params.get("format") === "pdf") return download(await renderPdf(name, blocks), `${name}.pdf`, "application/pdf", { inline: true });
  return download(renderHtml(name, blocks, { autoPrint: params.get("print") === "1" }), `${name}.html`, "text/html; charset=utf-8", { inline: true });
}
