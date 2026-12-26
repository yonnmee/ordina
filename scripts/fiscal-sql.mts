// Escribe db/migrations/012_facturacion_fiscal.sql y la parte fiscal de db/schema.sql a partir de src/lib/fiscal/ddl.ts.
// Uso: npm run fiscal:sql
import { readFileSync, writeFileSync } from "node:fs";
import { migrationFile, schemaWithFiscal } from "../src/lib/fiscal/ddl.ts";

const root = new URL("../db/", import.meta.url);
const schema = new URL("schema.sql", root);
writeFileSync(new URL("migrations/012_facturacion_fiscal.sql", root), migrationFile());
writeFileSync(schema, schemaWithFiscal(readFileSync(schema, "utf8")));
