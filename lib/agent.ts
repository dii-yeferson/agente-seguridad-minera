// Loop de tool calling: el LLM decide qué herramienta usar, el navegador la ejecuta y devuelve el resultado.
// El loop se DETIENE cuando el agente propone un plan: la decisión queda en manos del supervisor.
import type { Contexto } from "./datos";
import { NOMBRES_MODELO } from "./onnx";
import { ejecutarHerramienta, HERRAMIENTAS, type Plan } from "./tools";

export interface LlamadaHerramienta {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface Mensaje {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: LlamadaHerramienta[];
  tool_call_id?: string;
}

export type PasoTraza =
  | { tipo: "llm"; ms: number; contenido: string | null; herramientas_solicitadas: { nombre: string; args: unknown }[] }
  | {
      tipo: "herramienta";
      nombre: string;
      args: unknown;
      ok: boolean;
      validaciones: string[];
      resultado?: unknown;
      error?: string;
      ms: number;
    };

export interface Traza {
  id: string;
  inicio: string;
  fin?: string;
  modelo_llm?: string;
  pregunta: string;
  pasos: PasoTraza[];
  respuesta?: string | null;
  plan_propuesto?: string;
  error?: string;
}

export type EventoAgente =
  | { tipo: "herramienta_inicio"; id: string; nombre: string; args: unknown }
  | { tipo: "herramienta_fin"; id: string; nombre: string; ok: boolean; resultado?: unknown; error?: string; ms: number }
  | { tipo: "mina"; mine_id: string };

const MAX_ITERACIONES = 8;

export function promptSistema(ctx: Contexto): string {
  const m = ctx.metricas;
  return `Eres el asistente del jefe de seguridad de un corporativo minero. Ayudas a decidir a qué unidades mineras enviar inspecciones de seguridad, con datos reales de MSHA (EE.UU.).

DATOS DISPONIBLES (tabla DuckDB \`gold\`, una fila por mina y trimestre, ${ctx.filasGold.toLocaleString("es-PE")} filas):
- mine_id (texto, 7 dígitos), nombre_mina, estado_eeuu (código de 2 letras), tipo_mina (Surface/Underground/Facility), coal_metal (C=carbón, M=metálica/no metálica), commodity, estado_actual
- anio, trimestre, periodo (ej. '2024-T3'), q_idx (índice de trimestre = anio*4 + trimestre - 1)
- horas_trabajadas (horas-hombre del trimestre), empleados_prom, lesiones (lesiones registrables), accidentes_dp (accidentes con días perdidos), dias_perdidos
- tasa_lesiones = lesiones / horas_trabajadas × 200,000 (tasa de incidencia estándar), tasa_lesiones_4t y tasa_lesiones_12t (últimos 4 y 12 trimestres), accidentes_dp_4t, tasa_dp_4t, dias_perdidos_4t
- es_subterranea, es_carbon (0/1), etiqueta (1 si hubo accidente con días perdidos el trimestre siguiente), es_actual (1 = último trimestre completo)
Último trimestre completo: ${ctx.periodoActual}. Las predicciones son para ${ctx.periodoPredicho}. Hay ${ctx.minas.length.toLocaleString("es-PE")} unidades activas.

MODELO: ${NOMBRES_MODELO[m.modelo_elegido] ?? m.modelo_elegido}, elegido frente a Random Forest por interpretabilidad (empate técnico en AUC y costo). Umbral de decisión: ${(m.umbral * 100).toFixed(2)}% (minimiza el costo con inspección S/ ${m.costos.costo_inspeccion_soles.toLocaleString("es-PE")} y accidente S/ ${m.costos.costo_accidente_soles.toLocaleString("es-PE")}).

REGLAS:
1. Toda cifra sale de una herramienta. Nunca inventes datos, minas ni probabilidades.
2. Para preguntas sobre el historial usa consultar_datos con SQL sobre gold. Para tasas agregadas calcula sum(lesiones)/sum(horas_trabajadas)*200000, no promedies tasas.
3. Para el riesgo futuro de una mina usa predecir; si preguntan por qué, usa explicar_prediccion; si plantean un "¿y si...?", usa simular_escenario.
4. Para un plan de inspección usa proponer_plan_inspeccion. El plan queda PENDIENTE: nunca digas que se ejecutó o registró; el supervisor lo aprueba o rechaza en pantalla.
5. Si una herramienta devuelve un error de validación, explícalo al supervisor con claridad y no adivines el dato.
6. Responde en español, breve y claro, para un jefe de seguridad. Probabilidades en porcentaje; tasas "por 200,000 horas-hombre".`;
}

async function llamarLLM(mensajes: Mensaje[]) {
  const r = await fetch("/api/llm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: mensajes, tools: HERRAMIENTAS }),
  });
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(cuerpo.error ?? `El servicio LLM respondió ${r.status}`);
  const msg = cuerpo.choices?.[0]?.message;
  if (!msg) throw new Error("Respuesta del LLM sin contenido");
  return { msg: msg as Mensaje, modelo: cuerpo.model as string | undefined };
}

function parsearArgs(texto: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(texto || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

const recortar = (s: string, n = 8000) => (s.length > n ? `${s.slice(0, n)}… [recortado]` : s);

export async function turnoAgente(
  ctx: Contexto,
  historial: Mensaje[],
  pregunta: string,
  onEvento: (e: EventoAgente) => void,
): Promise<{ historial: Mensaje[]; respuesta: string | null; plan: Plan | null; traza: Traza }> {
  const traza: Traza = { id: crypto.randomUUID(), inicio: new Date().toISOString(), pregunta, pasos: [] };
  const hist: Mensaje[] = [...historial, { role: "user", content: pregunta }];
  let plan: Plan | null = null;

  try {
    for (let i = 0; i < MAX_ITERACIONES; i++) {
      const t0 = performance.now();
      const { msg, modelo } = await llamarLLM([{ role: "system", content: promptSistema(ctx) }, ...hist.slice(-30)]);
      traza.modelo_llm = modelo;
      const llamadas = msg.tool_calls ?? [];
      traza.pasos.push({
        tipo: "llm",
        ms: Math.round(performance.now() - t0),
        contenido: msg.content ?? null,
        herramientas_solicitadas: llamadas.map((c) => ({ nombre: c.function.name, args: parsearArgs(c.function.arguments) })),
      });
      hist.push({ role: "assistant", content: msg.content ?? null, ...(llamadas.length ? { tool_calls: llamadas } : {}) });

      if (llamadas.length === 0) {
        traza.respuesta = msg.content;
        break;
      }

      for (const c of llamadas) {
        const args = parsearArgs(c.function.arguments);
        onEvento({ tipo: "herramienta_inicio", id: c.id, nombre: c.function.name, args });
        if (args && typeof args.mine_id === "string") onEvento({ tipo: "mina", mine_id: args.mine_id.padStart(7, "0") });
        const t1 = performance.now();
        const res = args
          ? await ejecutarHerramienta(ctx, c.function.name, args)
          : { ok: false, error: "Validación: los argumentos no son JSON válido.", validaciones: [] };
        const ms = Math.round(performance.now() - t1);
        onEvento({ tipo: "herramienta_fin", id: c.id, nombre: c.function.name, ok: res.ok, resultado: res.resultado, error: res.error, ms });
        traza.pasos.push({ tipo: "herramienta", nombre: c.function.name, args, ...res, ms });
        if (res.ok && c.function.name === "proponer_plan_inspeccion") plan = res.resultado as Plan;
        hist.push({
          role: "tool",
          tool_call_id: c.id,
          content: recortar(JSON.stringify(res.ok ? res.resultado : { error: res.error })),
        });
      }

      if (plan) {
        traza.plan_propuesto = plan.plan_id;
        traza.respuesta = null;
        break;
      }
    }
  } catch (e) {
    traza.error = e instanceof Error ? e.message : String(e);
  }
  traza.fin = new Date().toISOString();
  return { historial: hist, respuesta: traza.respuesta ?? null, plan, traza };
}
