import mysql from "mysql2/promise";

/** Servidor de pruebas: el de compose.pruebas.yml o, en GitHub Actions, el que indique TEST_MYSQL_URL. */
const SERVER = process.env.TEST_MYSQL_URL || "mysql://root:pruebas@127.0.0.1:3307";

/**
 * Dirección de una base de pruebas. Estas bases se BORRAN al empezar, así que solo se acepta un servidor de esta misma
 * máquina y un nombre terminado en "_pruebas". Nunca se lee DATABASE_URL: ahí puede estar la base real.
 */
export function testDatabaseUrl(name: string): string {
  const url = new URL(SERVER);
  if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error("Las pruebas solo corren contra un MySQL de esta máquina.");
  if (!/^[a-z_]+_pruebas$/.test(name)) throw new Error('El nombre de la base de pruebas tiene que terminar en "_pruebas".');
  url.pathname = `/${name}`;
  return url.toString();
}

/** Deja la base vacía. Las tablas las crea la app sola (src/lib/schema.ts), igual que en producción. */
export async function resetDatabase(name: string): Promise<void> {
  testDatabaseUrl(name);
  const conn = await mysql.createConnection({ uri: SERVER }).catch((error: Error) => {
    throw new Error(`No hay base de pruebas. Enciéndela con "npm run base:pruebas". (${error.message})`);
  });
  try {
    await conn.query(`DROP DATABASE IF EXISTS ${name}`);
    await conn.query(`CREATE DATABASE ${name}`);
  } finally {
    await conn.end();
  }
}
