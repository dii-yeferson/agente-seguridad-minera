"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { turnoAgente, type EventoAgente, type Mensaje, type Traza } from "@/lib/agent";
import { cargarContexto, historiaMina, type Contexto, type PuntoMina } from "@/lib/datos";
import { num, pct } from "@/lib/formato";
import { NOMBRES_MODELO } from "@/lib/onnx";
import { explicar, type Contribucion, type Plan } from "@/lib/tools";
import AgentChat, { type ItemChat } from "./AgentChat";
import AuditLog, { type EntradaAuditoria } from "./AuditLog";
import ExplanationPanel from "./ExplanationPanel";
import IncidenceChart from "./IncidenceChart";
import MineRanking from "./MineRanking";
import ModelPanel from "./ModelPanel";
import RiskGauge from "./RiskGauge";
import ScenarioSimulator from "./ScenarioSimulator";

const CLAVE_AUDITORIA = "auditoria-inspecciones-v1";
let contador = 0;
const nuevoId = () => `i${Date.now()}-${contador++}`;

function descargarJson(nombre: string, datos: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(datos, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

export default function Dashboard() {
  const [ctx, setCtx] = useState<Contexto | null>(null);
  const [paso, setPaso] = useState("Iniciando");
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [seleccion, setSeleccion] = useState<string | null>(null);
  const [historia, setHistoria] = useState<PuntoMina[]>([]);
  const [contribPorMina, setContribPorMina] = useState<{ id: string; datos: Contribucion[] } | null>(null);
  const [items, setItems] = useState<ItemChat[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [llm, setLlm] = useState<"desconocido" | "en_linea" | "sin_conexion">("desconocido");
  const [modeloLlm, setModeloLlm] = useState<string | null>(null);
  const [auditoria, setAuditoria] = useState<EntradaAuditoria[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      return JSON.parse(localStorage.getItem(CLAVE_AUDITORIA) ?? "[]");
    } catch {
      return [];
    }
  });
  const [panelModelo, setPanelModelo] = useState(false);
  const historial = useRef<Mensaje[]>([]);
  const trazas = useRef<Traza[]>([]);

  useEffect(() => {
    cargarContexto(setPaso)
      .then((c) => {
        setCtx(c);
        setSeleccion(c.minas[0]?.mine_id ?? null);
      })
      .catch((e) => setErrorCarga(e instanceof Error ? e.message : String(e)));
  }, []);

  const mina = useMemo(() => (ctx && seleccion ? ctx.porId.get(seleccion) ?? null : null), [ctx, seleccion]);
  const contrib = contribPorMina && mina && contribPorMina.id === mina.mine_id ? contribPorMina.datos : null;

  useEffect(() => {
    if (!ctx || !mina) return;
    let vigente = true;
    historiaMina(mina.mine_id).then((h) => vigente && setHistoria(h));
    explicar(ctx, mina).then((c) => vigente && setContribPorMina({ id: mina.mine_id, datos: c }));
    return () => {
      vigente = false;
    };
  }, [ctx, mina]);

  const guardarAuditoria = (lista: EntradaAuditoria[]) => {
    setAuditoria(lista);
    localStorage.setItem(CLAVE_AUDITORIA, JSON.stringify(lista));
  };

  const conversar = useCallback(
    async (pregunta: string, visible: ItemChat | null) => {
      if (!ctx) return;
      if (visible) setItems((xs) => [...xs, visible]);
      setOcupado(true);
      const onEvento = (e: EventoAgente) => {
        if (e.tipo === "mina") {
          if (ctx.porId.has(e.mine_id)) setSeleccion(e.mine_id);
        } else if (e.tipo === "herramienta_inicio") {
          setItems((xs) => [...xs, { id: e.id, tipo: "herramienta", nombre: e.nombre, args: e.args, estado: "ejecutando" }]);
        } else {
          setItems((xs) =>
            xs.map((x) =>
              x.id === e.id && x.tipo === "herramienta"
                ? { ...x, estado: e.ok ? "ok" : "error", resultado: e.resultado, error: e.error, ms: e.ms }
                : x,
            ),
          );
        }
      };
      const r = await turnoAgente(ctx, historial.current, pregunta, onEvento);
      historial.current = r.historial;
      trazas.current.push(r.traza);
      if (r.traza.modelo_llm) setModeloLlm(r.traza.modelo_llm);
      if (r.traza.error) {
        setLlm("sin_conexion");
        setItems((xs) => [...xs, { id: nuevoId(), tipo: "error", texto: r.traza.error!, trazaId: r.traza.id }]);
      } else {
        setLlm("en_linea");
      }
      if (r.respuesta) setItems((xs) => [...xs, { id: nuevoId(), tipo: "agente", texto: r.respuesta!, trazaId: r.traza.id }]);
      if (r.plan) setItems((xs) => [...xs, { id: nuevoId(), tipo: "plan", plan: r.plan!, trazaId: r.traza.id }]);
      setOcupado(false);
    },
    [ctx],
  );

  const enviar = (texto: string) => conversar(texto, { id: nuevoId(), tipo: "usuario", texto });

  const decidir = (plan: Plan, decision: "APROBADO" | "RECHAZADO", comentario: string) => {
    const entrada: EntradaAuditoria = {
      id: nuevoId(),
      fecha: new Date().toISOString(),
      usuario: "Supervisor de seguridad",
      plan_id: plan.plan_id,
      periodo_objetivo: plan.periodo_objetivo,
      decision,
      comentario: comentario.trim() || null,
      unidades: plan.items.map((i) => `${i.mine_id} · ${i.nombre_mina}`),
      costo_inspecciones_soles: plan.costo_inspecciones_soles,
      beneficio_neto_esperado_soles: plan.beneficio_neto_esperado_soles,
    };
    guardarAuditoria([entrada, ...auditoria]);
    setItems((xs) => xs.map((x) => (x.tipo === "plan" && x.plan.plan_id === plan.plan_id ? { ...x, decision } : x)));
    const traza = trazas.current.find((t) => t.plan_propuesto === plan.plan_id) as Traza & { decision_humana?: unknown };
    if (traza) traza.decision_humana = entrada;
    const aviso =
      `[Decisión del supervisor] El plan ${plan.plan_id} fue ${decision}` +
      (comentario.trim() ? ` con el comentario: "${comentario.trim()}"` : "") +
      ". Quedó registrado en el log de auditoría. Confírmalo en una frase con el id del plan, la decisión y el costo de inspecciones; no describas las unidades (tipo, estado, mineral): ya están en la tarjeta del plan.";
    conversar(aviso, { id: nuevoId(), tipo: "sistema", texto: `Plan ${plan.plan_id} ${decision.toLowerCase()} por el supervisor` });
  };

  const descargarTraza = (id: string) => {
    const t = trazas.current.find((x) => x.id === id);
    if (t) descargarJson(`traza_${t.inicio.slice(0, 19).replace(/[:T]/g, "-")}.json`, t);
  };

  if (errorCarga) {
    return (
      <main className="grid min-h-screen place-items-center p-6">
        <div className="vidrio max-w-lg p-8 text-center">
          <p className="text-lg font-semibold">No se pudieron cargar los datos</p>
          <p className="mt-2 text-sm text-white/60">{errorCarga}</p>
          <p className="mt-4 text-sm text-white/50">
            Verifica que <code>gold.parquet</code>, <code>modelo.onnx</code> y <code>metricas.json</code> estén en{" "}
            <code>public/data/</code>.
          </p>
        </div>
      </main>
    );
  }

  if (!ctx) {
    return (
      <main className="grid min-h-screen place-items-center">
        <div className="flex flex-col items-center gap-5">
          <motion.div
            className="h-14 w-14 rounded-full border-[3px] border-white/15 border-t-[#0a84ff]"
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 0.9, ease: "linear" }}
          />
          <p className="text-sm text-white/60">{paso}…</p>
        </div>
      </main>
    );
  }

  const m = ctx.metricas;
  const top = ctx.minas[0]?.mine_id ?? "0100003";
  const sugerencias = [
    `¿Qué 5 estados tuvieron la mayor tasa de lesiones en ${ctx.periodoActual.slice(0, 4)}?`,
    `¿Cuál es el riesgo de la mina ${top} y por qué?`,
    `¿Y si la mina ${top} contrata 50 trabajadores más?`,
    "Propón un plan de 8 inspecciones para el próximo trimestre",
    "¿Qué riesgo tiene la mina 9999999?",
  ];
  const tendencia = mina && mina.probPrev !== null ? (mina.prob - mina.probPrev) * 100 : null;

  return (
    <main className="mx-auto max-w-[1880px] px-4 pb-10 pt-5 lg:px-6">
      <header className="vidrio mb-5 flex flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div className="flex items-center gap-4">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-[#ff9f0a] to-[#ff453a] text-2xl shadow-lg shadow-orange-500/30">
            ⛑
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight lg:text-2xl">Priorización de inspecciones de seguridad</h1>
            <p className="text-sm text-white/55">
              Datos hasta {ctx.periodoActual} · predicción para {ctx.periodoPredicho} · {num(ctx.minas.length)} unidades
              activas · {num(ctx.filasGold)} registros mina-trimestre
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="vidrio-suave px-3 py-1.5">
            Modelo: <b>{NOMBRES_MODELO[m.modelo_elegido]}</b> · umbral <b>{pct(m.umbral, 2)}</b>
          </span>
          <span className="vidrio-suave flex items-center gap-2 px-3 py-1.5">
            <span
              className={`h-2 w-2 rounded-full ${
                llm === "sin_conexion" ? "bg-[#ff453a]" : llm === "en_linea" ? "bg-[#30d158]" : "bg-white/40"
              }`}
            />
            LLM {llm === "sin_conexion" ? "sin conexión" : llm === "en_linea" ? "en línea" : "en espera"}
          </span>
          <button
            onClick={() => setPanelModelo(true)}
            className="rounded-full bg-white px-4 py-1.5 font-medium text-black transition hover:bg-white/85"
          >
            Modelos y umbral
          </button>
        </div>
      </header>

      <div className="grid gap-5 xl:grid-cols-[340px_minmax(0,1fr)_440px]">
        <MineRanking
          minas={ctx.minas}
          umbral={m.umbral}
          seleccion={seleccion}
          onSeleccionar={setSeleccion}
        />

        <section className="flex min-w-0 flex-col gap-5">
          <AnimatePresence mode="wait">
            {mina && (
              <motion.div
                key={mina.mine_id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25 }}
                className="vidrio grid gap-6 p-6 lg:grid-cols-[260px_1fr]"
              >
                <RiskGauge prob={mina.prob} umbral={m.umbral} />
                <div className="flex min-w-0 flex-col gap-4">
                  <div>
                    <p className="titulo-panel">Unidad seleccionada · #{mina.posicion} del ranking</p>
                    <h2 className="mt-1 truncate text-3xl font-semibold tracking-tight">{mina.nombre_mina}</h2>
                    <p className="mt-1 text-white/55">
                      Mine ID {mina.mine_id} · {mina.estado_eeuu} · {mina.tipo_mina} · {mina.commodity} ·{" "}
                      {mina.coal_metal === "C" ? "Carbón" : "Metálica / no metálica"}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {[
                      ["Trabajadores", num(mina.features.empleados_prom)],
                      ["Horas-hombre (trim.)", num(mina.features.horas_trabajadas)],
                      ["Tasa lesiones 4 trim.", num(mina.features.tasa_lesiones_4t, 2)],
                      ["Acc. con días perdidos 4 trim.", num(mina.features.accidentes_dp_4t)],
                    ].map(([k, v]) => (
                      <div key={k} className="vidrio-suave px-4 py-3">
                        <p className="text-xs text-white/50">{k}</p>
                        <p className="tabular mt-1 text-xl font-semibold">{v}</p>
                      </div>
                    ))}
                  </div>
                  {tendencia !== null && (
                    <p className="text-sm text-white/60">
                      Respecto al trimestre anterior el riesgo{" "}
                      {Math.abs(tendencia) < 0.05 ? (
                        <b>se mantuvo</b>
                      ) : (
                        <b style={{ color: tendencia > 0 ? "#ff453a" : "#30d158" }}>
                          {tendencia > 0 ? "subió" : "bajó"} {Math.abs(tendencia).toFixed(1)} pp
                        </b>
                      )}
                      . Las tasas son por 200,000 horas-hombre.
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <IncidenceChart historia={historia} sector={ctx.sector} nombre={mina?.nombre_mina ?? ""} />

          <div className="grid gap-5 2xl:grid-cols-2">
            <ExplanationPanel contribuciones={contrib} />
            {mina && <ScenarioSimulator key={mina.mine_id} ctx={ctx} mina={mina} />}
          </div>

          <AuditLog entradas={auditoria} onExportar={() => descargarJson("log_auditoria.json", auditoria)} />
        </section>

        <AgentChat
          items={items}
          ocupado={ocupado}
          llm={llm}
          modeloLlm={modeloLlm}
          sugerencias={sugerencias}
          onEnviar={enviar}
          onDecidir={decidir}
          onDescargarTraza={descargarTraza}
          onDescargarTodo={() => descargarJson("trazas_sesion.json", trazas.current)}
        />
      </div>

      <ModelPanel abierto={panelModelo} onCerrar={() => setPanelModelo(false)} metricas={m} verificacion={ctx.verificacion} />
    </main>
  );
}
