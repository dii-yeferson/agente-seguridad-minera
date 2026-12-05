// Las 5 herramientas del agente, con validación de los argumentos que envía el LLM.
// Todas corren en el navegador: si el LLM no responde, el tablero sigue funcionando con estas mismas funciones.
import type { Contexto, Mina } from "./datos";
import { consultar } from "./duckdb";
import { ETIQUETAS, predecirLote, predecirUno, type Features } from "./onnx";

export class ErrorValidacion extends Error {}

export interface ItemPlan {
  posicion: number;
  mine_id: string;
  nombre_mina: string;
  estado_eeuu: string;
  tipo_mina: string;
  probabilidad: number;
  tasa_lesiones_4t: number;
  accidentes_dp_4t: number;
}

export interface Plan {
  plan_id: string;
  estado: "PENDIENTE_APROBACION";
  periodo_objetivo: string;
  umbral: number;
  criterio: string;
  items: ItemPlan[];
  costo_inspecciones_soles: number;
  costo_evitado_esperado_soles: number;
  beneficio_neto_esperado_soles: number;
  nota: string;
}

export interface ResultadoHerramienta {
  ok: boolean;
  resultado?: unknown;
  error?: string;
  validaciones: string[];
}

// ---------------------------------------------------------------- esquemas (formato OpenAI tool calling)

export const HERRAMIENTAS = [
  {
    type: "function",
    function: {
      name: "consultar_datos",
      description:
        "Ejecuta una consulta SQL de solo lectura (DuckDB) sobre la tabla `gold` (grano mina-trimestre). " +
        "Úsala para responder preguntas sobre el historial de accidentabilidad. Solo SELECT/WITH sobre `gold`. " +
        "Devuelve como máximo 200 filas.",
      parameters: {
        type: "object",
        properties: {
          sql: { type: "string", description: "Consulta SELECT sobre la tabla gold." },
          proposito: { type: "string", description: "Qué pregunta del supervisor responde esta consulta." },
        },
        required: ["sql"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "predecir",
      description:
        "Probabilidad de que la mina tenga un accidente con días perdidos el próximo trimestre, con el umbral de " +
        "decisión y la clasificación (inspeccionar o no). Usa los datos del último trimestre completo.",
      parameters: {
        type: "object",
        properties: { mine_id: { type: "string", description: "Mine ID de MSHA, 7 dígitos (ej. 0100003)." } },
        required: ["mine_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "explicar_prediccion",
      description:
        "Explica qué variables empujaron la predicción de una mina: compara la probabilidad real con la que tendría " +
        "si cada variable tomara el valor mediano del sector.",
      parameters: {
        type: "object",
        properties: { mine_id: { type: "string", description: "Mine ID de 7 dígitos." } },
        required: ["mine_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "simular_escenario",
      description:
        "Recalcula la probabilidad de una mina con variables modificadas (escenario hipotético). Los valores son " +
        "ABSOLUTOS (el nuevo valor, no la diferencia). Si cambias empleados_prom sin indicar horas_trabajadas, las " +
        "horas se ajustan en la misma proporción.",
      parameters: {
        type: "object",
        properties: {
          mine_id: { type: "string", description: "Mine ID de 7 dígitos." },
          cambios: {
            type: "object",
            description:
              "Nuevos valores. Claves permitidas: horas_trabajadas, empleados_prom, tasa_lesiones, tasa_lesiones_4t, " +
              "tasa_lesiones_12t, accidentes_dp_4t, tasa_dp_4t, dias_perdidos_4t, es_subterranea (0/1), es_carbon (0/1).",
            additionalProperties: { type: "number" },
          },
        },
        required: ["mine_id", "cambios"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "proponer_plan_inspeccion",
      description:
        "Propone un plan de inspección priorizado para el próximo trimestre. NO ejecuta nada: queda PENDIENTE de " +
        "aprobación del supervisor, que lo aprueba o rechaza en pantalla.",
      parameters: {
        type: "object",
        properties: {
          cantidad: { type: "integer", description: "Número de inspecciones disponibles (1 a 50). Por defecto 10." },
          estado_eeuu: { type: "string", description: "Opcional: código de 2 letras para limitar a un estado (ej. WV)." },
          mine_ids: {
            type: "array",
            items: { type: "string" },
            description: "Opcional: lista explícita de minas a incluir (se ordenan por riesgo).",
          },
          criterio: { type: "string", description: "Breve justificación del plan para el supervisor." },
        },
      },
    },
  },
] as const;

export type NombreHerramienta = (typeof HERRAMIENTAS)[number]["function"]["name"];

// ---------------------------------------------------------------- validaciones

const MAX_HORAS_POR_TRABAJADOR = 24 * 92; // físicamente imposible superar 24 h × 92 días en un trimestre
const BINARIAS = ["es_subterranea", "es_carbon"];

async function validarMina(ctx: Contexto, valor: unknown, v: string[]): Promise<Mina> {
  if (typeof valor !== "string" && typeof valor !== "number") throw new ErrorValidacion("mine_id es obligatorio.");
  let id = String(valor).trim();
  if (!/^\d{1,7}$/.test(id)) throw new ErrorValidacion(`mine_id "${id}" no es válido: debe tener hasta 7 dígitos.`);
  id = id.padStart(7, "0");
  const mina = ctx.porId.get(id);
  if (mina) {
    v.push(`mine_id ${id} existe y está activa en ${ctx.periodoActual}`);
    return mina;
  }
  const hist = await consultar(`SELECT max(periodo) AS ultimo FROM gold WHERE mine_id = '${id}'`);
  if (hist[0]?.ultimo) {
    throw new ErrorValidacion(
      `La mina ${id} existe en el histórico pero no reportó horas-hombre en ${ctx.periodoActual} ` +
        `(último trimestre con actividad: ${hist[0].ultimo}). No se puede predecir.`,
    );
  }
  throw new ErrorValidacion(`La mina ${id} no existe en la tabla oro. Verifica el Mine ID.`);
}

const PROHIBIDAS =
  /\b(insert|update|delete|drop|create|alter|attach|detach|copy|export|import|pragma|install|load|set|reset|call|checkpoint|vacuum|truncate|grant|use)\b/i;
const FUNCIONES_ARCHIVO = /\b(read_\w+|\w+_scan|glob|parquet_\w+|sniff_csv)\s*\(/i;

function validarSql(sql: unknown, v: string[]): string {
  if (typeof sql !== "string" || !sql.trim()) throw new ErrorValidacion("Falta la consulta SQL.");
  let q = sql.trim().replace(/;\s*$/, "");
  if (q.length > 3000) throw new ErrorValidacion("La consulta es demasiado larga (máx. 3000 caracteres).");
  if (q.includes(";")) throw new ErrorValidacion("Solo se permite una sentencia.");
  if (!/^(select|with)\b/i.test(q)) throw new ErrorValidacion("Solo se permiten consultas SELECT o WITH.");
  const sinTexto = q.replace(/'([^']|'')*'/g, "''");
  const prohibida = sinTexto.match(PROHIBIDAS);
  if (prohibida) throw new ErrorValidacion(`Palabra no permitida en la consulta: ${prohibida[1].toUpperCase()}.`);
  if (FUNCIONES_ARCHIVO.test(sinTexto)) throw new ErrorValidacion("No se permite leer archivos: usa solo la tabla gold.");
  const ctes = new Set([...sinTexto.matchAll(/\b([a-z_][\w]*)\s+as\s*\(/gi)].map((m) => m[1].toLowerCase()));
  for (const m of sinTexto.matchAll(/\b(from|join)\s+([a-z_"][\w."]*)/gi)) {
    const tabla = m[2].replace(/"/g, "").toLowerCase();
    if (tabla !== "gold" && !ctes.has(tabla)) {
      throw new ErrorValidacion(`Tabla no permitida: "${m[2]}". Solo se puede consultar la tabla gold.`);
    }
  }
  q = q.replace(/\s+/g, " ");
  v.push("SQL de solo lectura, una sentencia, restringido a la tabla gold");
  return q;
}

function validarCambios(ctx: Contexto, mina: Mina, cambios: unknown, v: string[]) {
  if (!cambios || typeof cambios !== "object" || Array.isArray(cambios)) {
    throw new ErrorValidacion("cambios debe ser un objeto {variable: nuevo_valor}.");
  }
  const entradas = Object.entries(cambios as Record<string, unknown>);
  if (entradas.length === 0) throw new ErrorValidacion("No se indicó ningún cambio.");
  const { features, rangos } = ctx.metricas;
  const nuevo: Features = { ...mina.features };
  const notas: string[] = [];
  for (const [k, val] of entradas) {
    if (!features.includes(k)) {
      throw new ErrorValidacion(`Variable desconocida: "${k}". Permitidas: ${features.join(", ")}.`);
    }
    const x = Number(val);
    if (!Number.isFinite(x)) throw new ErrorValidacion(`El valor de ${k} no es numérico.`);
    if (x < 0) throw new ErrorValidacion(`${k} = ${x} es imposible: no puede ser negativo.`);
    if (BINARIAS.includes(k) && x !== 0 && x !== 1) throw new ErrorValidacion(`${k} solo puede ser 0 o 1.`);
    const tope = Math.max(rangos[k]?.max ?? 0, 1) * 3;
    if (!BINARIAS.includes(k) && x > tope) {
      throw new ErrorValidacion(`${k} = ${x} está fuera de rango (máximo observado en el sector: ${rangos[k]?.max}).`);
    }
    if (k === "accidentes_dp_4t" && !Number.isInteger(x)) throw new ErrorValidacion("accidentes_dp_4t debe ser entero.");
    nuevo[k] = x;
  }
  const claves = entradas.map(([k]) => k);
  if (claves.includes("empleados_prom") && !claves.includes("horas_trabajadas") && mina.features.empleados_prom > 0) {
    nuevo.horas_trabajadas = mina.features.horas_trabajadas * (nuevo.empleados_prom / mina.features.empleados_prom);
    notas.push(
      `horas_trabajadas ajustadas proporcionalmente: ${Math.round(mina.features.horas_trabajadas)} → ${Math.round(nuevo.horas_trabajadas)}`,
    );
  }
  if (nuevo.empleados_prom > 0 && nuevo.horas_trabajadas / nuevo.empleados_prom > MAX_HORAS_POR_TRABAJADOR) {
    throw new ErrorValidacion(
      `Escenario imposible: ${Math.round(nuevo.horas_trabajadas / nuevo.empleados_prom)} horas por trabajador en un trimestre ` +
        `(máximo físico ${MAX_HORAS_POR_TRABAJADOR}).`,
    );
  }
  if (nuevo.empleados_prom === 0 && nuevo.horas_trabajadas > 0) {
    throw new ErrorValidacion("Escenario imposible: hay horas trabajadas sin trabajadores.");
  }
  v.push("Variables y rangos físicamente posibles verificados");
  return { nuevo, notas };
}

// ---------------------------------------------------------------- lógica compartida con el tablero

export const clasificar = (p: number, umbral: number) =>
  p >= umbral ? "ALTO RIESGO: se recomienda inspeccionar" : "Riesgo bajo el umbral: no prioritaria";

export interface Contribucion {
  variable: string;
  etiqueta: string;
  valor: number;
  mediana_sector: number;
  efecto_pp: number;
  /** Solo con regresión logística: coeficiente × (valor estandarizado − mediana estandarizada), en log-odds. */
  contribucion_logodds?: number;
  coeficiente?: number;
}

export async function explicar(ctx: Contexto, mina: Mina): Promise<Contribucion[]> {
  const { features, referencia_mediana, features_log1p, parametros_logistica: lr } = ctx.metricas;
  const z = (f: string, x: number) =>
    lr ? ((features_log1p.includes(f) ? Math.log1p(Math.max(x, 0)) : x) - lr.media[f]) / lr.escala[f] : 0;
  const variantes = features.map((f) => ({ ...mina.features, [f]: referencia_mediana[f] ?? 0 }));
  const probs = await predecirLote(variantes);
  return features
    .map((f, i) => ({
      variable: f,
      etiqueta: ETIQUETAS[f] ?? f,
      valor: mina.features[f],
      mediana_sector: referencia_mediana[f] ?? 0,
      efecto_pp: (mina.prob - probs[i]) * 100,
      ...(lr && {
        coeficiente: lr.coeficientes[f],
        contribucion_logodds: lr.coeficientes[f] * (z(f, mina.features[f]) - z(f, referencia_mediana[f] ?? 0)),
      }),
    }))
    .sort((a, b) => Math.abs(b.efecto_pp) - Math.abs(a.efecto_pp));
}

export async function simular(ctx: Contexto, mina: Mina, cambios: Record<string, number>) {
  const v: string[] = [];
  const { nuevo, notas } = validarCambios(ctx, mina, cambios, v);
  return { nuevo, notas, prob: await predecirUno(nuevo) };
}

function construirPlan(ctx: Contexto, minas: Mina[], criterio: string): Plan {
  const { umbral, costos } = ctx.metricas;
  const ahora = new Date();
  const id = `PLAN-${ahora.toISOString().slice(0, 19).replace(/[-:T]/g, "")}`;
  const evitado = minas.reduce(
    (s, m) => s + m.prob * costos.eficacia_inspeccion * costos.costo_accidente_soles,
    0,
  );
  const costo = minas.length * costos.costo_inspeccion_soles;
  return {
    plan_id: id,
    estado: "PENDIENTE_APROBACION",
    periodo_objetivo: ctx.periodoPredicho,
    umbral,
    criterio,
    items: minas.map((m, i) => ({
      posicion: i + 1,
      mine_id: m.mine_id,
      nombre_mina: m.nombre_mina,
      estado_eeuu: m.estado_eeuu,
      tipo_mina: m.tipo_mina,
      probabilidad: Number(m.prob.toFixed(4)),
      tasa_lesiones_4t: Number(m.features.tasa_lesiones_4t.toFixed(2)),
      accidentes_dp_4t: m.features.accidentes_dp_4t,
    })),
    costo_inspecciones_soles: Math.round(costo),
    costo_evitado_esperado_soles: Math.round(evitado),
    beneficio_neto_esperado_soles: Math.round(evitado - costo),
    nota: "Propuesta del agente. No se ejecuta ni se registra hasta que el supervisor la apruebe.",
  };
}

// ---------------------------------------------------------------- ejecución

export async function ejecutarHerramienta(
  ctx: Contexto,
  nombre: string,
  args: Record<string, unknown>,
): Promise<ResultadoHerramienta> {
  const v: string[] = [];
  try {
    switch (nombre) {
      case "consultar_datos": {
        const sql = validarSql(args.sql, v);
        const filas = await consultar(`SELECT * FROM (${sql}) AS consulta LIMIT 200`);
        return {
          ok: true,
          validaciones: v,
          resultado: {
            total_filas: filas.length,
            filas: filas.slice(0, 50),
            nota: filas.length > 50 ? "Se muestran 50 de las filas devueltas." : undefined,
          },
        };
      }
      case "predecir": {
        const m = await validarMina(ctx, args.mine_id, v);
        const { umbral } = ctx.metricas;
        return {
          ok: true,
          validaciones: v,
          resultado: {
            mine_id: m.mine_id,
            nombre_mina: m.nombre_mina,
            estado_eeuu: m.estado_eeuu,
            tipo_mina: m.tipo_mina,
            datos_hasta: ctx.periodoActual,
            trimestre_predicho: ctx.periodoPredicho,
            probabilidad: Number(m.prob.toFixed(4)),
            umbral,
            clasificacion: clasificar(m.prob, umbral),
            posicion_ranking: `${m.posicion} de ${ctx.minas.length}`,
            probabilidad_trimestre_anterior: m.probPrev === null ? null : Number(m.probPrev.toFixed(4)),
            variables: m.features,
          },
        };
      }
      case "explicar_prediccion": {
        const m = await validarMina(ctx, args.mine_id, v);
        const contrib = await explicar(ctx, m);
        return {
          ok: true,
          validaciones: v,
          resultado: {
            mine_id: m.mine_id,
            nombre_mina: m.nombre_mina,
            probabilidad: Number(m.prob.toFixed(4)),
            metodo:
              "efecto_pp = probabilidad real − probabilidad si esa variable tuviera el valor mediano del sector " +
              "(en puntos porcentuales; positivo = sube el riesgo)." +
              (ctx.metricas.parametros_logistica
                ? " contribucion_logodds = coeficiente de la regresión logística × (valor − mediana), ambos estandarizados: " +
                  "es la descomposición exacta y aditiva de la predicción frente a una mina mediana."
                : ""),
            contribuciones: contrib.map((c) => ({
              ...c,
              efecto_pp: Number(c.efecto_pp.toFixed(2)),
              ...(c.contribucion_logodds !== undefined && {
                contribucion_logodds: Number(c.contribucion_logodds.toFixed(3)),
                coeficiente: Number(c.coeficiente!.toFixed(4)),
              }),
            })),
          },
        };
      }
      case "simular_escenario": {
        const m = await validarMina(ctx, args.mine_id, v);
        const { nuevo, notas } = validarCambios(ctx, m, args.cambios, v);
        const p = await predecirUno(nuevo);
        const { umbral } = ctx.metricas;
        return {
          ok: true,
          validaciones: v,
          resultado: {
            mine_id: m.mine_id,
            nombre_mina: m.nombre_mina,
            probabilidad_actual: Number(m.prob.toFixed(4)),
            probabilidad_escenario: Number(p.toFixed(4)),
            diferencia_pp: Number(((p - m.prob) * 100).toFixed(2)),
            clasificacion_actual: clasificar(m.prob, umbral),
            clasificacion_escenario: clasificar(p, umbral),
            cambios_aplicados: Object.fromEntries(
              Object.keys(nuevo)
                .filter((k) => nuevo[k] !== m.features[k])
                .map((k) => [k, { antes: m.features[k], despues: Number(nuevo[k].toFixed(2)) }]),
            ),
            notas,
          },
        };
      }
      case "proponer_plan_inspeccion": {
        const cantidad = args.cantidad === undefined ? 10 : Number(args.cantidad);
        if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 50) {
          throw new ErrorValidacion("cantidad debe ser un entero entre 1 y 50.");
        }
        let candidatas: Mina[];
        if (Array.isArray(args.mine_ids) && args.mine_ids.length > 0) {
          candidatas = [];
          for (const id of args.mine_ids) candidatas.push(await validarMina(ctx, id, []));
          candidatas = [...new Map(candidatas.map((m) => [m.mine_id, m])).values()].sort((a, b) => b.prob - a.prob);
          v.push(`${candidatas.length} mine_id verificados`);
        } else {
          candidatas = ctx.minas;
          if (args.estado_eeuu !== undefined && args.estado_eeuu !== null && args.estado_eeuu !== "") {
            const est = String(args.estado_eeuu).trim().toUpperCase();
            if (!/^[A-Z]{2}$/.test(est)) throw new ErrorValidacion(`estado_eeuu "${est}" no es un código de 2 letras.`);
            candidatas = candidatas.filter((m) => m.estado_eeuu === est);
            if (candidatas.length === 0) throw new ErrorValidacion(`No hay minas activas en el estado ${est}.`);
            v.push(`estado ${est} verificado`);
          }
        }
        const elegidas = candidatas.slice(0, cantidad);
        v.push(`cantidad ${cantidad} dentro del rango permitido`);
        const sobreUmbral = elegidas.filter((m) => m.prob >= ctx.metricas.umbral).length;
        const criterio =
          (typeof args.criterio === "string" && args.criterio.trim()) ||
          "Unidades con mayor probabilidad de accidente con días perdidos el próximo trimestre.";
        const plan = construirPlan(ctx, elegidas, criterio);
        return {
          ok: true,
          validaciones: v,
          resultado: { ...plan, unidades_sobre_umbral: `${sobreUmbral} de ${elegidas.length}` },
        };
      }
      default:
        throw new ErrorValidacion(`Herramienta desconocida: ${nombre}`);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: e instanceof ErrorValidacion ? `Validación: ${msg}` : `Error al ejecutar: ${msg}`, validaciones: v };
  }
}
