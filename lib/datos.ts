// Carga inicial del tablero: tabla oro (DuckDB) + modelo (ONNX) → ranking de unidades del trimestre actual.
import { consultar, type Fila } from "./duckdb";
import { cargarMetricas, predecirLote, type Features, type Metricas } from "./onnx";

export interface Mina {
  mine_id: string;
  nombre_mina: string;
  estado_eeuu: string;
  tipo_mina: string;
  coal_metal: string;
  commodity: string;
  features: Features;
  prob: number;
  probPrev: number | null;
  posicion: number;
}

export interface PuntoSector {
  periodo: string;
  q_idx: number;
  tasa: number;
}

export interface Contexto {
  metricas: Metricas;
  minas: Mina[];
  porId: Map<string, Mina>;
  periodoActual: string;
  periodoPredicho: string;
  qActual: number;
  sector: PuntoSector[];
  filasGold: number;
  minasHistoricas: number;
  /** casos_verificacion de metricas.json recalculados en el navegador */
  verificacion: { casos: number; diferenciaMax: number } | null;
}

const periodoDe = (q: number) => `${Math.floor(q / 4)}-T${(q % 4) + 1}`;

function aFeatures(f: Fila, nombres: string[]): Features {
  const out: Features = {};
  for (const n of nombres) out[n] = Number(f[n] ?? 0);
  return out;
}

export async function cargarContexto(progreso: (paso: string) => void): Promise<Contexto> {
  progreso("Cargando DuckDB-WASM y gold.parquet");
  const [{ q, filas, minas_hist }] = (await consultar(
    "SELECT max(q_idx) AS q, count(*) AS filas, count(DISTINCT mine_id) AS minas_hist FROM gold",
  )) as { q: number; filas: number; minas_hist: number }[];

  progreso("Cargando modelo ONNX");
  const metricas = await cargarMetricas();
  const casos = metricas.casos_verificacion ?? [];
  const pCasos = casos.length ? await predecirLote(casos.map((c) => c.features)) : [];
  const verificacion = casos.length
    ? { casos: casos.length, diferenciaMax: Math.max(...casos.map((c, i) => Math.abs(pCasos[i] - c.probabilidad_sklearn))) }
    : null;

  progreso("Calculando el riesgo de cada unidad");
  const cols = ["mine_id", "nombre_mina", "estado_eeuu", "tipo_mina", "coal_metal", "commodity", ...metricas.features];
  const actuales = await consultar(`SELECT ${cols.join(", ")} FROM gold WHERE q_idx = ${q}`);
  const previas = await consultar(`SELECT ${cols.join(", ")} FROM gold WHERE q_idx = ${q - 1}`);

  const [pAct, pPrev] = await Promise.all([
    predecirLote(actuales.map((f) => aFeatures(f, metricas.features))),
    predecirLote(previas.map((f) => aFeatures(f, metricas.features))),
  ]);
  const prev = new Map(previas.map((f, i) => [String(f.mine_id), pPrev[i]]));

  const minas: Mina[] = actuales
    .map((f, i) => ({
      mine_id: String(f.mine_id),
      nombre_mina: String(f.nombre_mina ?? "Sin nombre"),
      estado_eeuu: String(f.estado_eeuu ?? "—"),
      tipo_mina: String(f.tipo_mina ?? "—"),
      coal_metal: String(f.coal_metal ?? "—"),
      commodity: String(f.commodity ?? "—"),
      features: aFeatures(f, metricas.features),
      prob: pAct[i],
      probPrev: prev.get(String(f.mine_id)) ?? null,
      posicion: 0,
    }))
    .sort((a, b) => b.prob - a.prob);
  minas.forEach((m, i) => (m.posicion = i + 1));

  progreso("Calculando la tasa del sector");
  const sector = (await consultar(
    `SELECT periodo, q_idx, sum(lesiones) / sum(horas_trabajadas) * 200000 AS tasa
     FROM gold GROUP BY periodo, q_idx ORDER BY q_idx`,
  )) as unknown as PuntoSector[];

  return {
    metricas,
    minas,
    porId: new Map(minas.map((m) => [m.mine_id, m])),
    periodoActual: periodoDe(q),
    periodoPredicho: periodoDe(q + 1),
    qActual: q,
    sector,
    filasGold: filas,
    minasHistoricas: minas_hist,
    verificacion,
  };
}

export interface PuntoMina {
  periodo: string;
  q_idx: number;
  tasa_lesiones: number;
  lesiones: number;
  accidentes_dp: number;
  horas_trabajadas: number;
}

export async function historiaMina(mineId: string): Promise<PuntoMina[]> {
  if (!/^\d{7}$/.test(mineId)) return [];
  return (await consultar(
    `SELECT periodo, q_idx, tasa_lesiones, lesiones, accidentes_dp, horas_trabajadas
     FROM gold WHERE mine_id = '${mineId}' ORDER BY q_idx`,
  )) as unknown as PuntoMina[];
}
