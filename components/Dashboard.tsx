"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { turnoAgente, type EventoAgente, type Mensaje, type Traza } from "@/lib/agent";
import { cargarContexto, historiaMina, type Contexto, type PuntoMina } from "@/lib/datos";
import { cargarConversaciones, DURACION_MS, guardarConversaciones, purgarVencidas, type Conversacion } from "@/lib/historialChat";
import { NOMBRES_MODELO } from "@/lib/onnx";
import { explicar, type Contribucion, type Plan } from "@/lib/tools";
import AgentChat, { type ItemChat } from "./AgentChat";
import { type EntradaAuditoria } from "./AuditLog";
import BarraSuperior from "./BarraSuperior";
import { LogoAgente } from "./Iconos";
import MenuLateral, { MENU, type Vista } from "./MenuLateral";
import MineRanking, { type FiltroRanking } from "./MineRanking";
import ModelPanel from "./ModelPanel";
import { VistaComoFunciona, VistaPlanes, VistaResumen, VistaTrazas, VistaUnidad } from "./Vistas";

const CLAVE_AUDITORIA = "auditoria-inspecciones-v1";
let contador = 0;
const nuevoId = () => `i${Date.now()}-${contador++}`;
const VISTAS = new Set<string>(MENU.map((m) => m.vista));
const vistaDeHash = (): Vista | null => {
  const h = typeof window === "undefined" ? "" : window.location.hash.slice(1);
  return VISTAS.has(h) ? (h as Vista) : null;
};

// Pantalla ancha (≥ 1536 px): el agente va como columna fija; si no, como panel flotante.
const CONSULTA_ANCHA = "(min-width: 1536px)";
const suscribirAncho = (cb: () => void) => {
  const mq = window.matchMedia(CONSULTA_ANCHA);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const usePantallaAncha = () =>
  useSyncExternalStore(suscribirAncho, () => window.matchMedia(CONSULTA_ANCHA).matches, () => true);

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
  const [trazas, setTrazas] = useState<Traza[]>([]);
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
  // Navegación: la vista vive en el hash (#ranking, #unidad…) para que funcionen atrás/adelante y los enlaces.
  const [vista, setVista] = useState<Vista>(() => vistaDeHash() ?? "resumen");
  const [menuPlegado, setMenuPlegado] = useState(false);
  const [menuMovil, setMenuMovil] = useState(false);
  const ancha = usePantallaAncha();
  const [agenteVisible, setAgenteVisible] = useState(() => typeof window !== "undefined" && window.matchMedia(CONSULTA_ANCHA).matches);
  const [rankingPlegado, setRankingPlegado] = useState(false);
  const [filtroRanking, setFiltroRanking] = useState<{ n: number; f: FiltroRanking }>({ n: 0, f: {} });
  const historial = useRef<Mensaje[]>([]);
  // Historial del chat: la conversación actual se arma desde `items`; las demás vienen de localStorage (24 h).
  // El id se asigna con la primera pregunta (Date.now no puede usarse al prerenderizar).
  const [conversacionId, setConversacionId] = useState("");
  const [creada, setCreada] = useState<string | null>(null);
  const [actualizada, setActualizada] = useState<string | null>(null);
  const [otras, setOtras] = useState<Conversacion[]>(cargarConversaciones);

  useEffect(() => {
    cargarContexto(setPaso)
      .then((c) => {
        setCtx(c);
        setSeleccion(c.minas[0]?.mine_id ?? null);
      })
      .catch((e) => setErrorCarga(e instanceof Error ? e.message : String(e)));
  }, []);

  useEffect(() => {
    const alCambiar = () => setVista(vistaDeHash() ?? "resumen");
    window.addEventListener("hashchange", alCambiar);
    return () => window.removeEventListener("hashchange", alCambiar);
  }, []);

  const ir = useCallback((v: Vista) => {
    setVista(v);
    if (window.location.hash !== `#${v}`) history.pushState(null, "", `#${v}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const irMina = useCallback(
    (id: string) => {
      setSeleccion(id);
      ir("unidad");
    },
    [ir],
  );

  const irRanking = (f: FiltroRanking) => {
    setFiltroRanking((x) => ({ n: x.n + 1, f }));
    ir("ranking");
  };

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

  const actual = useMemo<Conversacion | null>(() => {
    if (items.length === 0 || !actualizada) return null;
    const ids = new Set(items.flatMap((x) => ("trazaId" in x ? [x.trazaId] : [])));
    const primera = items.find((x) => x.tipo === "usuario");
    return {
      id: conversacionId,
      titulo: (primera?.texto ?? "Conversación").slice(0, 90),
      creada: creada ?? actualizada,
      actualizada,
      items,
      historial: [],
      trazas: trazas.filter((x) => ids.has(x.id)),
    };
  }, [items, trazas, conversacionId, creada, actualizada]);
  const conversaciones = useMemo(() => (actual ? [actual, ...otras] : otras), [actual, otras]);

  // Persistir al terminar cada turno (no mientras el agente trabaja).
  useEffect(() => {
    if (ocupado) return;
    guardarConversaciones(actual ? [{ ...actual, historial: historial.current }, ...otras] : otras);
  }, [actual, otras, ocupado]);

  const empezarDeCero = () => {
    setItems([]);
    historial.current = [];
    setConversacionId("");
    setCreada(null);
    setActualizada(null);
  };

  // Borrado automático: revisa cada minuto qué conversaciones pasaron las 24 h.
  useEffect(() => {
    const t = setInterval(() => {
      setOtras((xs) => {
        const vivas = purgarVencidas(xs);
        return vivas.length === xs.length ? xs : vivas;
      });
      if (!ocupado && actualizada && Date.now() - new Date(actualizada).getTime() >= DURACION_MS) {
        setItems([]);
        historial.current = [];
        setConversacionId("");
        setCreada(null);
        setActualizada(null);
      }
    }, 60_000);
    return () => clearInterval(t);
  }, [actualizada, ocupado]);

  /** Guarda la conversación actual entre las demás antes de cambiar a otra. */
  const archivarActual = (resto: Conversacion[]) => (actual ? [{ ...actual, historial: historial.current }, ...resto] : resto);

  const nuevaConversacion = () => {
    if (ocupado || items.length === 0) return;
    setOtras((xs) => archivarActual(xs));
    empezarDeCero();
  };

  const abrirConversacion = (id: string) => {
    const c = otras.find((x) => x.id === id);
    if (!c || ocupado) return;
    setOtras(archivarActual(otras.filter((x) => x.id !== id)));
    setItems(c.items);
    historial.current = c.historial;
    setConversacionId(c.id);
    setCreada(c.creada);
    setActualizada(c.actualizada);
    setTrazas((ts) => [...ts, ...c.trazas.filter((n) => !ts.some((x) => x.id === n.id))]);
  };

  const eliminarConversacion = (id: string) => {
    if (ocupado) return;
    if (id === conversacionId) empezarDeCero();
    else setOtras((xs) => xs.filter((x) => x.id !== id));
  };

  const guardarAuditoria = (lista: EntradaAuditoria[]) => {
    setAuditoria(lista);
    localStorage.setItem(CLAVE_AUDITORIA, JSON.stringify(lista));
  };

  const conversar = useCallback(
    async (pregunta: string, visible: ItemChat | null) => {
      if (!ctx) return;
      if (visible) setItems((xs) => [...xs, visible]);
      setOcupado(true);
      setCreada((c) => c ?? new Date().toISOString());
      setConversacionId((c) => c || nuevoId());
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
      setTrazas((ts) => [...ts, r.traza]);
      if (r.traza.modelo_llm) setModeloLlm(r.traza.modelo_llm);
      if (r.traza.error) {
        setLlm("sin_conexion");
        setItems((xs) => [...xs, { id: nuevoId(), tipo: "error", texto: r.traza.error!, trazaId: r.traza.id }]);
      } else {
        setLlm("en_linea");
      }
      if (r.respuesta) setItems((xs) => [...xs, { id: nuevoId(), tipo: "agente", texto: r.respuesta!, trazaId: r.traza.id }]);
      if (r.plan) setItems((xs) => [...xs, { id: nuevoId(), tipo: "plan", plan: r.plan!, trazaId: r.traza.id }]);
      setActualizada(new Date().toISOString());
      setOcupado(false);
    },
    [ctx],
  );

  const enviar = (texto: string) => conversar(texto, { id: nuevoId(), tipo: "usuario", texto });

  /** Desde cualquier vista: abre el agente (panel o página) y le envía la pregunta. */
  const preguntar = (texto: string) => {
    if (ocupado) return;
    if (vista !== "agente") setAgenteVisible(true);
    enviar(texto);
  };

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
    setTrazas((ts) => ts.map((t) => (t.plan_propuesto === plan.plan_id ? { ...t, decision_humana: entrada } : t)));
    const aviso =
      `[Decisión del supervisor] El plan ${plan.plan_id} fue ${decision}` +
      (comentario.trim() ? ` con el comentario: "${comentario.trim()}"` : "") +
      ". Quedó registrado en el log de auditoría. Confírmalo en una frase con el id del plan, la decisión y el costo de inspecciones; no describas las unidades (tipo, estado, mineral): ya están en la tarjeta del plan.";
    conversar(aviso, { id: nuevoId(), tipo: "sistema", texto: `Plan ${plan.plan_id} ${decision.toLowerCase()} por el supervisor` });
  };

  const descargarTraza = (id: string) => {
    const t = trazas.find((x) => x.id === id);
    if (t) descargarJson(`traza_${t.inicio.slice(0, 19).replace(/[:T]/g, "-")}.json`, t);
  };
  const descargarTodo = () => descargarJson("trazas_sesion.json", trazas);

  const planes = useMemo(
    () => items.flatMap((x) => (x.tipo === "plan" ? [{ plan: x.plan, decision: x.decision }] : [])),
    [items],
  );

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
  const anio = ctx.periodoActual.slice(0, 4);
  const sugerencias = [
    `¿Qué 5 estados tuvieron la mayor tasa de lesiones en ${anio}?`,
    `¿Cuál es el riesgo de la mina ${mina?.mine_id ?? top} y por qué?`,
    `¿Y si la mina ${mina?.mine_id ?? top} contrata 50 trabajadores más?`,
    "Propón un plan de 8 inspecciones para el próximo trimestre",
    "¿Qué riesgo tiene la mina 9999999?",
  ];
  const sobreUmbral = ctx.minas.filter((x) => x.prob >= m.umbral).length;
  const pendientes = planes.filter((p) => !p.decision).length;

  const chat = (modo: "panel" | "pagina") => (
    <AgentChat
      modo={modo}
      items={items}
      ocupado={ocupado}
      llm={llm}
      modeloLlm={modeloLlm}
      sugerencias={sugerencias}
      onEnviar={enviar}
      onDecidir={decidir}
      onDescargarTraza={descargarTraza}
      onDescargarTodo={descargarTodo}
      onVerMina={irMina}
      onOcultar={modo === "panel" ? () => setAgenteVisible(false) : undefined}
      conversaciones={conversaciones}
      conversacionActual={conversacionId}
      onNueva={nuevaConversacion}
      onAbrir={abrirConversacion}
      onEliminar={eliminarConversacion}
    />
  );

  let contenido;
  switch (vista) {
    case "resumen":
      contenido = (
        <VistaResumen
          ctx={ctx}
          planesPendientes={pendientes}
          decisiones={auditoria.length}
          onMina={irMina}
          onRanking={irRanking}
          onPreguntar={preguntar}
        />
      );
      break;
    case "ranking":
      contenido = (
        <MineRanking
          key={filtroRanking.n}
          variante="pagina"
          minas={ctx.minas}
          umbral={m.umbral}
          seleccion={seleccion}
          onSeleccionar={irMina}
          filtroInicial={filtroRanking.f}
        />
      );
      break;
    case "unidad":
      contenido = mina ? (
        <VistaUnidad
          ctx={ctx}
          mina={mina}
          historia={historia}
          contrib={contrib}
          rankingPlegado={rankingPlegado}
          onPlegarRanking={setRankingPlegado}
          onSeleccionar={setSeleccion}
          onPreguntar={preguntar}
        />
      ) : null;
      break;
    case "agente":
      contenido = chat("pagina");
      break;
    case "planes":
      contenido = (
        <VistaPlanes
          planes={planes}
          auditoria={auditoria}
          onDecidir={decidir}
          onExportar={() => descargarJson("log_auditoria.json", auditoria)}
          onMina={irMina}
          onPreguntar={preguntar}
        />
      );
      break;
    case "trazas":
      contenido = <VistaTrazas trazas={trazas} onDescargar={descargarTraza} onDescargarTodo={descargarTodo} />;
      break;
    case "modelo":
      contenido = <ModelPanel metricas={m} verificacion={ctx.verificacion} />;
      break;
    case "como-funciona":
      contenido = <VistaComoFunciona trazas={trazas} modeloLlm={modeloLlm} minaEjemplo={top} anio={anio} onPreguntar={preguntar} />;
      break;
  }

  const panelAgente = agenteVisible && vista !== "agente";

  return (
    <div className="mx-auto flex min-h-screen max-w-[2200px] items-start gap-3 p-3">
      <MenuLateral
        vista={vista}
        onIr={ir}
        plegado={menuPlegado}
        onPlegar={() => setMenuPlegado((x) => !x)}
        abiertoMovil={menuMovil}
        onCerrarMovil={() => setMenuMovil(false)}
        contadores={{ ranking: sobreUmbral, planes: pendientes, trazas: trazas.length }}
        nombreUnidad={mina?.nombre_mina ?? null}
      />

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <BarraSuperior
          vista={vista}
          minas={ctx.minas}
          umbral={m.umbral}
          modelo={NOMBRES_MODELO[m.modelo_elegido]}
          periodoActual={ctx.periodoActual}
          periodoPredicho={ctx.periodoPredicho}
          llm={llm}
          agenteVisible={panelAgente || vista === "agente"}
          ocupado={ocupado}
          onAbrirMenu={() => setMenuMovil(true)}
          onIr={ir}
          onMina={irMina}
          onAlternarAgente={() => (vista === "agente" ? ir("resumen") : setAgenteVisible((x) => !x))}
        />
        <main className="min-w-0 pb-6">
          <AnimatePresence mode="wait">
            <motion.div key={vista} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
              {contenido}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Agente: columna fija en pantallas anchas; panel flotante en las demás. */}
      {panelAgente && ancha && <div className="sticky top-3 w-[400px] shrink-0">{chat("panel")}</div>}
      <AnimatePresence>
        {panelAgente && !ancha && (
          <motion.div
            className="fixed inset-y-0 right-0 z-40 w-full max-w-[430px] p-3"
            initial={{ x: 460 }}
            animate={{ x: 0 }}
            exit={{ x: 460 }}
            transition={{ type: "spring", stiffness: 300, damping: 34 }}
          >
            <div className="h-full [&>aside]:!bg-[#0d1222]/92">{chat("panel")}</div>
          </motion.div>
        )}
      </AnimatePresence>
      {!panelAgente && vista !== "agente" && (
        <button
          onClick={() => setAgenteVisible(true)}
          className="fixed bottom-5 right-5 z-30 flex items-center gap-2 rounded-full bg-white py-1.5 pl-1.5 pr-4 text-sm font-medium text-black shadow-2xl shadow-black/50 hover:bg-white/90"
        >
          <LogoAgente tamano={34} />
          Agente
          {ocupado && <span className="h-2 w-2 animate-pulse rounded-full bg-[#0a84ff]" />}
        </button>
      )}
    </div>
  );
}
