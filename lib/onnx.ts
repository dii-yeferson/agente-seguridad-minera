// ONNX Runtime Web: el modelo elegido corre en el navegador. Las mismas features y la misma
// transformación log1p que en databricks/02_modelos.py, leídas desde metricas.json.

export interface EvalModelo {
  umbral: number;
  precision: number;
  recall: number;
  f1: number;
  roc_auc: number;
  pr_auc: number;
  matriz_confusion: { tp: number; fp: number; fn: number; tn: number };
  inspecciones: number;
  costo_total_soles: number;
  costo_por_mina_trimestre_soles: number;
}

export interface ResultadoModelo {
  umbral_optimo: number;
  validacion_umbral_0_5: EvalModelo;
  validacion_umbral_optimo: EvalModelo;
  prueba_umbral_0_5: EvalModelo;
  prueba_umbral_optimo: EvalModelo;
}

export interface Referencia {
  inspecciones: number;
  costo_total_soles: number;
  recall: number;
}

export interface FilaSensibilidad {
  razon: string;
  costo_accidente_soles: number;
  eficacia: number;
  caso_base: boolean;
  prueba_inspeccionar_todas_soles: number;
  prueba_regla_trimestre_anterior_soles: number;
  prueba_no_inspeccionar_soles: number;
  mejor_modelo_validacion: string;
  [modelo: string]: unknown;
}

export interface Metricas {
  modelo_elegido: string;
  umbral: number;
  criterio_eleccion: string;
  features: string[];
  features_log1p: string[];
  onnx: { input: string; output_probabilidades: string; columna_positiva: number };
  correccion_prior?: { pi_entrenamiento: number; formula: string };
  parametros_logistica?: {
    intercepto: number;
    coeficientes: Record<string, number>;
    media: Record<string, number>;
    escala: Record<string, number>;
  };
  costos: {
    costo_inspeccion_soles: number;
    costo_accidente_soles: number;
    eficacia_inspeccion: number;
    matriz: { TP: number; FP: number; FN: number; TN: number };
  };
  split: Record<string, { periodo: string; filas: number; tasa_positivos: number }>;
  modelos: Record<string, ResultadoModelo>;
  referencias_prueba: Record<string, Referencia>;
  curva_umbral_validacion: Record<string, { umbral: number; costo_soles: number; precision: number; recall: number }[]>;
  sensibilidad_costos?: FilaSensibilidad[];
  importancias: { tipo: string; valores: Record<string, number> };
  referencia_mediana: Record<string, number>;
  rangos: Record<string, { min: number; max: number; p01: number; p99: number }>;
  casos_verificacion?: { mine_id: string; periodo: string; features: Features; probabilidad_sklearn: number }[];
  diferencia_onnx_sklearn?: number;
}

export type Features = Record<string, number>;

export const ETIQUETAS: Record<string, string> = {
  horas_trabajadas: "Horas-hombre del trimestre",
  empleados_prom: "Trabajadores promedio",
  tasa_lesiones: "Tasa de lesiones (trimestre)",
  tasa_lesiones_4t: "Tasa de lesiones (últimos 4 trim.)",
  tasa_lesiones_12t: "Tasa de lesiones (últimos 12 trim.)",
  accidentes_dp_4t: "Accidentes con días perdidos (4 trim.)",
  tasa_dp_4t: "Tasa de accidentes con días perdidos (4 trim.)",
  dias_perdidos_4t: "Días perdidos (4 trim.)",
  es_subterranea: "Mina subterránea",
  es_carbon: "Mina de carbón",
};

export const NOMBRES_MODELO: Record<string, string> = {
  regresion_logistica: "Regresión logística",
  random_forest: "Random Forest",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ort = any;
let ort: Ort = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let sesion: Promise<any> | null = null;
let metricas: Metricas | null = null;

// Import en tiempo de ejecución desde /ort: el bundler no toca ONNX Runtime.
const importarUrl = new Function("u", "return import(u)") as (u: string) => Promise<Ort>;

export async function cargarMetricas(): Promise<Metricas> {
  if (!metricas) {
    const r = await fetch("/data/metricas.json");
    if (!r.ok) throw new Error("No se encontró /data/metricas.json");
    metricas = (await r.json()) as Metricas;
  }
  return metricas;
}

async function cargarSesion() {
  if (!sesion) {
    sesion = (async () => {
      ort = await importarUrl(`${window.location.origin}/ort/ort.wasm.min.mjs`);
      ort.env.wasm.wasmPaths = `${window.location.origin}/ort/`;
      ort.env.wasm.numThreads = 1;
      const r = await fetch("/data/modelo.onnx");
      if (!r.ok) throw new Error("No se encontró /data/modelo.onnx");
      return ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()), { executionProviders: ["wasm"] });
    })().catch((e) => {
      sesion = null;
      throw e;
    });
  }
  return sesion;
}

/** Probabilidad de accidente con días perdidos en t+1 para cada vector de features (escala original). */
export async function predecirLote(filas: Features[]): Promise<number[]> {
  if (filas.length === 0) return [];
  const m = await cargarMetricas();
  const s = await cargarSesion();
  const k = m.features.length;
  const datos = new Float32Array(filas.length * k);
  filas.forEach((f, i) =>
    m.features.forEach((nombre, j) => {
      const v = Number(f[nombre] ?? 0);
      datos[i * k + j] = m.features_log1p.includes(nombre) ? Math.log1p(Math.max(v, 0)) : v;
    }),
  );
  const salida = await s.run({ [m.onnx.input]: new ort.Tensor("float32", datos, [filas.length, k]) });
  const p = salida[m.onnx.output_probabilidades].data as Float32Array;
  // El modelo se entrenó con class_weight="balanced": se corrige la probabilidad al prior real (igual que en 02_modelos.py)
  const pi = m.correccion_prior?.pi_entrenamiento;
  const corregir = (pw: number) => (pi === undefined ? pw : (pw * pi) / (pw * pi + (1 - pw) * (1 - pi)));
  return filas.map((_, i) => corregir(p[i * 2 + m.onnx.columna_positiva]));
}

export async function predecirUno(f: Features): Promise<number> {
  return (await predecirLote([f]))[0];
}
