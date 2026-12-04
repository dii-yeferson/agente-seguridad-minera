// DuckDB-WASM: SQL real sobre gold.parquet, ejecutado en el navegador.
import * as duckdb from "@duckdb/duckdb-wasm";

export type Fila = Record<string, string | number | null>;

let conexion: Promise<duckdb.AsyncDuckDBConnection> | null = null;

async function iniciar(): Promise<duckdb.AsyncDuckDBConnection> {
  const base = window.location.origin;
  const worker = new Worker(`${base}/duckdb/duckdb-browser-eh.worker.js`);
  const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
  await db.instantiate(`${base}/duckdb/duckdb-eh.wasm`);

  const resp = await fetch("/data/gold.parquet");
  if (!resp.ok) throw new Error("No se encontró /data/gold.parquet");
  await db.registerFileBuffer("gold.parquet", new Uint8Array(await resp.arrayBuffer()));

  const conn = await db.connect();
  // La extensión Parquet se sirve desde este mismo dominio (public/duckdb-ext), no desde extensions.duckdb.org.
  await conn.query(`SET custom_extension_repository = '${base}/duckdb-ext'`);
  await conn.query("CREATE TABLE gold AS SELECT * FROM read_parquet('gold.parquet')");
  // Defensa en profundidad: desde aquí ninguna consulta puede leer archivos ni URLs externas.
  await conn.query("SET enable_external_access = false");
  await conn.query("SET lock_configuration = true");
  return conn;
}

export function conectar() {
  if (!conexion) {
    conexion = iniciar().catch((e) => {
      conexion = null;
      throw e;
    });
  }
  return conexion;
}

function normalizar(v: unknown): string | number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  return String(v);
}

export async function consultar(sql: string): Promise<Fila[]> {
  const conn = await conectar();
  const tabla = await conn.query(sql);
  const columnas = tabla.schema.fields.map((f) => f.name);
  return tabla.toArray().map((fila) => {
    const obj = fila.toJSON() as Record<string, unknown>;
    const out: Fila = {};
    for (const c of columnas) out[c] = normalizar(obj[c]);
    return out;
  });
}
