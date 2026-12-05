"use client";

import { motion } from "framer-motion";
import { useMemo, useState, type ReactNode } from "react";
import type { Traza } from "@/lib/agent";
import type { Contexto, Mina, PuntoMina } from "@/lib/datos";
import { colorRiesgo, num, pct } from "@/lib/formato";
import type { Contribucion, Plan } from "@/lib/tools";
import ApprovalCard from "./ApprovalCard";
import AuditLog, { type EntradaAuditoria } from "./AuditLog";
import ExplanationPanel from "./ExplanationPanel";
import { Icono, LogoAgente } from "./Iconos";
import IncidenceChart from "./IncidenceChart";
import type { FiltroRanking } from "./MineRanking";
import MineRanking from "./MineRanking";
import RiskGauge from "./RiskGauge";
import ScenarioSimulator from "./ScenarioSimulator";
import Seccion from "./Seccion";

// ---------------------------------------------------------------- piezas comunes

function Kpi({ etiqueta, valor, detalle, color, onClick }: { etiqueta: string; valor: string; detalle?: string; color?: string; onClick?: () => void }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      onClick={onClick}
      className={`vidrio-suave min-w-0 px-4 py-3 text-left ${onClick ? "transition hover:border-white/25 hover:bg-white/[0.09]" : ""}`}
    >
      <p className="truncate text-xs text-white/50" title={etiqueta}>
        {etiqueta}
      </p>
      <p className="tabular mt-1 truncate text-[clamp(1.1rem,1.6vw,1.5rem)] font-semibold leading-tight" style={{ color }} title={valor}>
        {valor}
      </p>
      {detalle && (
        <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-white/40" title={detalle}>
          {detalle}
          {onClick && <Icono nombre="flecha" className="h-3 w-3 shrink-0" />}
        </p>
      )}
    </Tag>
  );
}

const rejillaKpi = "grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,135px),1fr))]";

function Entrada({ children }: { children: ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="space-y-3">
      {children}
    </motion.div>
  );
}

// ---------------------------------------------------------------- Resumen

interface PropsResumen {
  ctx: Contexto;
  planesPendientes: number;
  decisiones: number;
  onMina: (id: string) => void;
  onRanking: (f: FiltroRanking) => void;
  onPreguntar: (texto: string) => void;
}

export function VistaResumen({ ctx, planesPendientes, decisiones, onMina, onRanking, onPreguntar }: PropsResumen) {
  const u = ctx.metricas.umbral;
  const sobre = useMemo(() => ctx.minas.filter((m) => m.prob >= u), [ctx.minas, u]);
  const promedio = ctx.minas.reduce((s, m) => s + m.prob, 0) / Math.max(ctx.minas.length, 1);
  const sectorUlt = ctx.sector.at(-1);

  const porEstado = useMemo(() => {
    const c = new Map<string, number>();
    for (const m of sobre) c.set(m.estado_eeuu, (c.get(m.estado_eeuu) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [sobre]);

  // Histograma: tramos de 1 punto porcentual hasta 25 %, el último acumula el resto.
  const histograma = useMemo(() => {
    const tramos = Array.from({ length: 26 }, (_, i) => ({ desde: i / 100, n: 0 }));
    for (const m of ctx.minas) tramos[Math.min(Math.floor(m.prob * 100), 25)].n++;
    return tramos;
  }, [ctx.minas]);
  const maxH = Math.max(...histograma.map((t) => t.n), 1);
  const niveles = [
    { t: "Bajo", n: ctx.minas.filter((m) => m.prob < u * 0.6).length, c: "#30d158" },
    { t: "Medio", n: ctx.minas.filter((m) => m.prob >= u * 0.6 && m.prob < u).length, c: "#ffd60a" },
    { t: "Alto (inspeccionar)", n: sobre.length, c: "#ff453a" },
  ];

  return (
    <Entrada>
      <div className={rejillaKpi}>
        <Kpi etiqueta="Unidades activas" valor={num(ctx.minas.length)} detalle={`${ctx.periodoActual}`} onClick={() => onRanking({})} />
        <Kpi
          etiqueta="Sobre el umbral"
          valor={num(sobre.length)}
          color="#ff453a"
          detalle={`${pct(sobre.length / ctx.minas.length)} · ver lista`}
          onClick={() => onRanking({ soloSobreUmbral: true })}
        />
        <Kpi etiqueta="Riesgo promedio" valor={pct(promedio)} detalle={`umbral ${pct(u, 2)}`} />
        {sectorUlt && <Kpi etiqueta="Tasa del sector" valor={num(sectorUlt.tasa, 2)} detalle={`por 200 mil h · ${sectorUlt.periodo}`} />}
        <Kpi etiqueta="Planes por aprobar" valor={num(planesPendientes)} color={planesPendientes ? "#ffd60a" : undefined} detalle={`${decisiones} decisiones`} />
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Seccion titulo="Top 10 de riesgo" subtitulo={`Predicción para ${ctx.periodoPredicho}`} acciones={<BotonTexto onClick={() => onRanking({})}>Ver todo</BotonTexto>}>
          <div className="space-y-1">
            {ctx.minas.slice(0, 10).map((m) => (
              <FilaMina key={m.mine_id} m={m} umbral={u} onClick={() => onMina(m.mine_id)} />
            ))}
          </div>
        </Seccion>

        <div className="space-y-3">
          <Seccion titulo="Distribución del riesgo" subtitulo="Cuántas unidades hay en cada nivel" ayuda="Cada barra agrupa las unidades por probabilidad (tramos de 1 punto). La línea blanca es el umbral.">
            <div className="mb-3 flex h-3 overflow-hidden rounded-full">
              {niveles.map((n) => (
                <div key={n.t} style={{ width: `${(n.n / ctx.minas.length) * 100}%`, background: n.c }} title={`${n.t}: ${num(n.n)}`} />
              ))}
            </div>
            <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/60">
              {niveles.map((n) => (
                <span key={n.t} className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ background: n.c }} /> {n.t} <b className="tabular text-white/85">{num(n.n)}</b>
                </span>
              ))}
            </div>
            <div className="relative flex h-28 items-end gap-[3px]">
              {histograma.map((t, i) => (
                <div
                  key={i}
                  className="group relative flex-1 rounded-t-[3px] transition hover:opacity-80"
                  style={{ height: `${Math.max((t.n / maxH) * 100, t.n ? 2 : 0)}%`, background: colorRiesgo(t.desde + 0.005, u) }}
                  title={`${i === 25 ? "≥ 25 %" : `${i}–${i + 1} %`}: ${num(t.n)} unidades`}
                />
              ))}
              <div className="pointer-events-none absolute inset-y-0 w-px bg-white/80" style={{ left: `${(Math.min(u, 0.26) / 0.26) * 100}%` }} />
            </div>
            <div className="mt-1 flex justify-between text-[10px] text-white/35">
              <span>0 %</span>
              <span>10 %</span>
              <span>20 %</span>
              <span>≥ 25 %</span>
            </div>
          </Seccion>

          <Seccion titulo="Estados con más unidades sobre el umbral" subtitulo="Clic para ver el ranking filtrado">
            <div className="space-y-1.5">
              {porEstado.map(([e, n]) => (
                <button
                  key={e}
                  onClick={() => onRanking({ estado: e, soloSobreUmbral: true })}
                  className="flex w-full items-center gap-3 rounded-xl px-2 py-1 text-left text-sm hover:bg-white/[0.06]"
                >
                  <span className="w-8 shrink-0 font-semibold">{e}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                    <span className="block h-full rounded-full bg-[#ff453a]/85" style={{ width: `${(n / porEstado[0][1]) * 100}%` }} />
                  </span>
                  <span className="tabular w-10 shrink-0 text-right text-white/70">{num(n)}</span>
                </button>
              ))}
            </div>
          </Seccion>
        </div>
      </div>

      <Seccion titulo="Tasa de lesiones del sector" subtitulo="Lesiones por 200 mil horas-hombre, por trimestre" ayuda="Pasa el cursor para leer un trimestre; haz clic para fijarlo.">
        <IncidenceChart historia={[]} sector={ctx.sector} nombre="" soloSector alto={220} />
      </Seccion>

      <Seccion titulo="Acciones rápidas" subtitulo="Se envían al agente">
        <div className="flex flex-wrap gap-2">
          {[
            "Propón un plan de 8 inspecciones para el próximo trimestre",
            `¿Cuál es el riesgo de la mina ${ctx.minas[0]?.mine_id} y por qué?`,
            `¿Qué 5 estados tuvieron la mayor tasa de lesiones en ${ctx.periodoActual.slice(0, 4)}?`,
          ].map((s) => (
            <button key={s} onClick={() => onPreguntar(s)} className="flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.05] py-1.5 pl-1.5 pr-3.5 text-sm hover:bg-white/10">
              <LogoAgente tamano={22} /> {s}
            </button>
          ))}
        </div>
      </Seccion>
    </Entrada>
  );
}

function BotonTexto({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs text-[#64d2ff] hover:bg-white/10">
      {children} <Icono nombre="flecha" className="h-3 w-3" />
    </button>
  );
}

function FilaMina({ m, umbral, onClick }: { m: Mina; umbral: number; onClick: () => void }) {
  const color = colorRiesgo(m.prob, umbral);
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 rounded-2xl px-2.5 py-2 text-left hover:bg-white/[0.06]">
      <span className="tabular w-6 shrink-0 text-center text-xs text-white/40">{m.posicion}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{m.nombre_mina}</span>
        <span className="block truncate text-[11px] text-white/40">
          {m.mine_id} · {m.estado_eeuu} · {m.tipo_mina}
        </span>
      </span>
      <span className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-white/10 sm:block">
        <span className="block h-full rounded-full" style={{ width: `${Math.min(m.prob * 100, 100)}%`, background: color }} />
      </span>
      <span className="tabular w-14 shrink-0 text-right text-sm font-semibold" style={{ color }}>
        {pct(m.prob)}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------- Unidad

interface PropsUnidad {
  ctx: Contexto;
  mina: Mina;
  historia: PuntoMina[];
  contrib: Contribucion[] | null;
  rankingPlegado: boolean;
  onPlegarRanking: (p: boolean) => void;
  onSeleccionar: (id: string) => void;
  onPreguntar: (texto: string) => void;
}

export function VistaUnidad({ ctx, mina, historia, contrib, rankingPlegado, onPlegarRanking, onSeleccionar, onPreguntar }: PropsUnidad) {
  const u = ctx.metricas.umbral;
  const tendencia = mina.probPrev !== null ? (mina.prob - mina.probPrev) * 100 : null;
  const etiquetas = [mina.estado_eeuu, mina.tipo_mina, mina.commodity];
  if (!/coal/i.test(mina.commodity)) etiquetas.push(mina.coal_metal === "C" ? "Carbón" : "Metálica / no metálica");

  return (
    <div className="flex items-start gap-3">
      <MineRanking
        variante="lateral"
        minas={ctx.minas}
        umbral={u}
        seleccion={mina.mine_id}
        onSeleccionar={onSeleccionar}
        plegado={rankingPlegado}
        onPlegar={onPlegarRanking}
      />
      <div className="min-w-0 flex-1">
        <Entrada key={mina.mine_id}>
          <section className="vidrio grid gap-5 p-5 md:grid-cols-[minmax(180px,230px)_minmax(0,1fr)] lg:p-6">
            <RiskGauge prob={mina.prob} umbral={u} />
            <div className="flex min-w-0 flex-col gap-4">
              <div className="min-w-0">
                <p className="titulo-panel">
                  #{mina.posicion} del ranking · Mine ID {mina.mine_id}
                </p>
                <h2 className="mt-1.5 line-clamp-2 break-words text-[clamp(1.3rem,2.3vw,2rem)] font-semibold leading-tight tracking-tight" title={mina.nombre_mina}>
                  {mina.nombre_mina}
                </h2>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {etiquetas.map((e) => (
                    <span key={e} className="max-w-full truncate rounded-full bg-white/[0.07] px-2.5 py-0.5 text-xs text-white/65">
                      {e}
                    </span>
                  ))}
                </div>
              </div>
              <div className={rejillaKpi}>
                <Kpi etiqueta="Trabajadores" valor={num(mina.features.empleados_prom)} />
                <Kpi etiqueta="Horas-hombre (trim.)" valor={num(mina.features.horas_trabajadas)} />
                <Kpi etiqueta="Tasa lesiones 4 trim." valor={num(mina.features.tasa_lesiones_4t, 2)} detalle="por 200 mil h" />
                <Kpi etiqueta="Acc. días perdidos 4 trim." valor={num(mina.features.accidentes_dp_4t)} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {tendencia !== null && (
                  <span className="mr-auto text-sm text-white/60">
                    vs. trimestre anterior:{" "}
                    {Math.abs(tendencia) < 0.05 ? (
                      <b>sin cambio</b>
                    ) : (
                      <b style={{ color: tendencia > 0 ? "#ff453a" : "#30d158" }}>
                        {tendencia > 0 ? "▲" : "▼"} {Math.abs(tendencia).toFixed(1)} pp
                      </b>
                    )}
                  </span>
                )}
                <button
                  onClick={() => document.getElementById("simulador")?.scrollIntoView({ behavior: "smooth", block: "start" })}
                  className="rounded-full border border-white/15 px-3.5 py-1.5 text-sm hover:bg-white/10"
                >
                  Simular escenario
                </button>
                <button
                  onClick={() => onPreguntar(`¿Cuál es el riesgo de la mina ${mina.mine_id} y por qué?`)}
                  className="flex items-center gap-2 rounded-full bg-white py-1 pl-1 pr-3.5 text-sm font-medium text-black hover:bg-white/85"
                >
                  <LogoAgente tamano={26} /> Preguntar al agente
                </button>
              </div>
            </div>
          </section>

          <Seccion
            titulo="Historial trimestral"
            subtitulo="Clic en el gráfico para ver el valor exacto"
            ayuda="Tasa = lesiones por 200,000 horas-hombre. La línea punteada es el sector. Al hacer clic se fija el trimestre y el ranking se encoge para dar espacio."
          >
            <IncidenceChart historia={historia} sector={ctx.sector} nombre={mina.nombre_mina} alto={rankingPlegado ? 290 : 250} onInteraccion={() => onPlegarRanking(true)} />
          </Seccion>

          <div className="grid grid-cols-1 gap-3 2xl:grid-cols-2">
            <Seccion titulo="¿Por qué este riesgo?" subtitulo="Variables que más empujan la predicción" ayuda="Cuánto cambiaría la probabilidad si cada variable tuviera el valor mediano del sector.">
              <ExplanationPanel contribuciones={contrib} />
            </Seccion>
            <Seccion id="simulador" titulo="Simulador ¿qué pasa si?" subtitulo="Mueve una variable y mira el nuevo riesgo">
              <ScenarioSimulator key={mina.mine_id} ctx={ctx} mina={mina} />
            </Seccion>
          </div>
        </Entrada>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Planes y auditoría

interface PropsPlanes {
  planes: { plan: Plan; decision?: "APROBADO" | "RECHAZADO" }[];
  auditoria: EntradaAuditoria[];
  onDecidir: (plan: Plan, d: "APROBADO" | "RECHAZADO", comentario: string) => void;
  onExportar: () => void;
  onMina: (id: string) => void;
  onPreguntar: (texto: string) => void;
}

export function VistaPlanes({ planes, auditoria, onDecidir, onExportar, onMina, onPreguntar }: PropsPlanes) {
  const pendientes = planes.filter((p) => !p.decision);
  return (
    <Entrada>
      <div className={rejillaKpi}>
        <Kpi etiqueta="Planes propuestos" valor={num(planes.length)} detalle="en esta sesión" />
        <Kpi etiqueta="Por aprobar" valor={num(pendientes.length)} color={pendientes.length ? "#ffd60a" : undefined} />
        <Kpi etiqueta="Aprobados" valor={num(auditoria.filter((a) => a.decision === "APROBADO").length)} color="#30d158" detalle="en el log" />
        <Kpi etiqueta="Rechazados" valor={num(auditoria.filter((a) => a.decision === "RECHAZADO").length)} detalle="en el log" />
      </div>

      <Seccion titulo="Planes del agente" subtitulo="Nada se ejecuta sin tu decisión">
        {planes.length === 0 ? (
          <div className="vidrio-suave flex flex-col items-center gap-3 px-4 py-8 text-center">
            <LogoAgente tamano={44} />
            <p className="text-sm text-white/55">El agente aún no propone planes en esta sesión.</p>
            <button onClick={() => onPreguntar("Propón un plan de 8 inspecciones para el próximo trimestre")} className="rounded-full bg-white px-4 py-1.5 text-sm font-medium text-black hover:bg-white/85">
              Pedir un plan de 8 inspecciones
            </button>
          </div>
        ) : (
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,420px),1fr))]">
            {[...planes].reverse().map((p) => (
              <ApprovalCard key={p.plan.plan_id} plan={p.plan} decision={p.decision} onDecidir={(d, c) => onDecidir(p.plan, d, c)} />
            ))}
          </div>
        )}
      </Seccion>

      <AuditLog entradas={auditoria} onExportar={onExportar} onMina={onMina} />
    </Entrada>
  );
}

// ---------------------------------------------------------------- Trazas

export function VistaTrazas({ trazas, onDescargar, onDescargarTodo }: { trazas: Traza[]; onDescargar: (id: string) => void; onDescargarTodo: () => void }) {
  const [abierta, setAbierta] = useState<string | null>(null);
  return (
    <Entrada>
      <Seccion
        titulo="Trazas de la sesión"
        subtitulo="Pregunta, herramientas, validaciones y respuesta de cada turno"
        acciones={
          <button onClick={onDescargarTodo} disabled={!trazas.length} className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1 text-xs hover:bg-white/10 disabled:opacity-40">
            <Icono nombre="descargar" className="h-3.5 w-3.5" /> Todas (JSON)
          </button>
        }
      >
        {trazas.length === 0 ? (
          <p className="vidrio-suave px-4 py-6 text-center text-sm text-white/45">Cada respuesta del agente deja aquí su traza.</p>
        ) : (
          <div className="space-y-2">
            {[...trazas].reverse().map((t) => {
              const herr = t.pasos.filter((p) => p.tipo === "herramienta");
              const ms = t.fin ? new Date(t.fin).getTime() - new Date(t.inicio).getTime() : null;
              const abierto = abierta === t.id;
              return (
                <div key={t.id} className="vidrio-suave overflow-hidden">
                  <button onClick={() => setAbierta(abierto ? null : t.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${t.error ? "bg-[#ff453a]" : "bg-[#30d158]"}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{t.pregunta}</span>
                      <span className="block truncate text-[11px] text-white/45">
                        {new Date(t.inicio).toLocaleTimeString("es-PE")} · {herr.length} herramienta{herr.length === 1 ? "" : "s"}
                        {ms !== null && ` · ${num(ms / 1000, 1)} s`}
                        {t.plan_propuesto && ` · plan ${t.plan_propuesto}`}
                      </span>
                    </span>
                    <motion.span animate={{ rotate: abierto ? 0 : -90 }} className="text-white/45">
                      <Icono nombre="abajo" className="h-4 w-4" />
                    </motion.span>
                  </button>
                  {abierto && (
                    <div className="border-t border-white/[0.07] px-4 py-3 text-xs">
                      <ol className="space-y-1.5">
                        {t.pasos.map((p, i) => (
                          <li key={i} className="flex gap-2">
                            <span className="tabular w-5 shrink-0 text-white/35">{i + 1}</span>
                            {p.tipo === "llm" ? (
                              <span className="min-w-0 text-white/70">
                                LLM decide{p.herramientas_solicitadas.length ? `: ${p.herramientas_solicitadas.map((h) => h.nombre).join(", ")}` : ": responder"}{" "}
                                <span className="text-white/35">· {num(p.ms / 1000, 1)} s</span>
                              </span>
                            ) : (
                              <span className="min-w-0">
                                <span className={p.ok ? "text-[#7ee2a0]" : "text-[#ff8a80]"}>{p.nombre}</span>{" "}
                                <span className="text-white/35">· {p.ms} ms</span>
                                {p.error && <span className="block text-[#ff8a80]">{p.error}</span>}
                              </span>
                            )}
                          </li>
                        ))}
                      </ol>
                      <button onClick={() => onDescargar(t.id)} className="mt-3 flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1 hover:bg-white/10">
                        <Icono nombre="descargar" className="h-3.5 w-3.5" /> Descargar traza
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Seccion>
    </Entrada>
  );
}

// ---------------------------------------------------------------- ¿Por qué es un agente?

const herramientasInfo = (id: string, anio: string) => [
  { nombre: "consultar_datos", que: "Consulta el historial con SQL de solo lectura (DuckDB, tabla gold).", ejemplo: `¿Qué 5 estados tuvieron la mayor tasa de lesiones en ${anio}?` },
  { nombre: "predecir", que: "Calcula la probabilidad de accidente con el modelo ONNX.", ejemplo: `¿Cuál es el riesgo de la mina ${id}?` },
  { nombre: "explicar_prediccion", que: "Dice qué variables empujan esa probabilidad.", ejemplo: `¿Por qué la mina ${id} tiene ese riesgo?` },
  { nombre: "simular_escenario", que: "Recalcula el riesgo con datos hipotéticos.", ejemplo: `¿Y si la mina ${id} contrata 50 trabajadores más?` },
  { nombre: "proponer_plan_inspeccion", que: "Arma un plan priorizado que queda pendiente de tu aprobación.", ejemplo: "Propón un plan de 8 inspecciones para el próximo trimestre" },
];

const CICLO: { t: string; d: string }[] = [
  { t: "Recibe", d: "tu pregunta" },
  { t: "Decide", d: "el LLM elige herramienta y argumentos" },
  { t: "Actúa", d: "la herramienta corre sobre los datos y el modelo" },
  { t: "Observa", d: "lee el resultado y decide si sigue (hasta 8 vueltas)" },
  { t: "Responde", d: "o propone un plan" },
  { t: "Tú apruebas", d: "o rechazas; queda en auditoría" },
];

interface PropsComo {
  trazas: Traza[];
  modeloLlm: string | null;
  minaEjemplo: string;
  anio: string;
  onPreguntar: (t: string) => void;
}

export function VistaComoFunciona({ trazas, modeloLlm, minaEjemplo, anio, onPreguntar }: PropsComo) {
  const usos = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of trazas) for (const p of t.pasos) if (p.tipo === "herramienta") c[p.nombre] = (c[p.nombre] ?? 0) + 1;
    return c;
  }, [trazas]);

  return (
    <Entrada>
      <section className="vidrio flex flex-col items-start gap-5 p-6 md:flex-row md:items-center lg:p-8">
        <LogoAgente tamano={72} />
        <div className="min-w-0">
          <h2 className="text-[clamp(1.3rem,2.2vw,1.8rem)] font-semibold leading-tight">Sí, es un agente: decide, actúa y se detiene ante ti</h2>
          <p className="mt-2 max-w-3xl text-white/65">
            Un chatbot solo redacta texto. Aquí el LLM ({modeloLlm ?? "vía NVIDIA"}) <b className="text-white">elige qué herramientas usar</b>, las ejecuta
            sobre los datos y el modelo reales, revisa lo que obtuvo y repite hasta poder responder. Lo que tiene impacto (un plan de inspección) espera tu
            aprobación.
          </p>
        </div>
      </section>

      <Seccion titulo="El ciclo del agente" subtitulo="Lo que pasa en cada pregunta">
        <ol className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(140px,1fr))]">
          {CICLO.map((c, i) => (
            <motion.li
              key={c.t}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.06 }}
              className={`vidrio-suave relative min-w-0 px-4 py-3 ${i === 5 ? "border-[#ffd60a]/40" : ""}`}
            >
              <span className="tabular text-xs text-white/40">{i + 1}</span>
              <p className={`font-semibold ${i === 5 ? "text-[#ffd60a]" : ""}`}>{c.t}</p>
              <p className="text-xs text-white/55">{c.d}</p>
            </motion.li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-white/45">Los pasos 2 a 4 se repiten: una pregunta puede usar varias herramientas en cadena (p. ej. predecir → explicar → simular).</p>
      </Seccion>

      <Seccion titulo="Sus 5 herramientas" subtitulo="Clic en «Probar» para verla en acción">
        <div className="space-y-1.5">
          {herramientasInfo(minaEjemplo, anio).map((h) => (
            <div key={h.nombre} className="flex flex-wrap items-center gap-3 rounded-2xl px-2.5 py-2 hover:bg-white/[0.05]">
              <code className="w-[200px] shrink-0 truncate text-sm text-[#64d2ff]">{h.nombre}</code>
              <span className="min-w-[200px] flex-1 text-sm text-white/70">{h.que}</span>
              <span className="tabular w-20 shrink-0 text-right text-xs text-white/45">{usos[h.nombre] ?? 0} usos</span>
              <button onClick={() => onPreguntar(h.ejemplo)} className="shrink-0 rounded-full border border-white/15 px-3 py-1 text-xs hover:bg-white/10" title={h.ejemplo}>
                Probar
              </button>
            </div>
          ))}
        </div>
      </Seccion>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Seccion titulo="Controles" subtitulo="Por qué se puede confiar en lo que hace">
          <ul className="space-y-2 text-sm text-white/70">
            {[
              "Solo cita cifras que devolvió una herramienta; no inventa datos.",
              "Cada entrada se valida: Mine ID existente, SQL de solo lectura, valores físicamente posibles.",
              "Un plan nunca se ejecuta solo: queda pendiente hasta que lo apruebas o rechazas.",
              "Cada decisión queda en el log de auditoría y cada turno en una traza descargable.",
              "Máximo 8 vueltas por pregunta; la clave del LLM vive solo en el servidor.",
            ].map((t) => (
              <li key={t} className="flex gap-2">
                <span className="text-[#30d158]">✓</span>
                {t}
              </li>
            ))}
          </ul>
        </Seccion>
        <Seccion titulo="Chatbot vs. este agente">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-white/45">
                <tr>
                  <th className="py-1.5 pr-3 font-medium" />
                  <th className="py-1.5 pr-3 font-medium">Chatbot</th>
                  <th className="py-1.5 font-medium">Agente</th>
                </tr>
              </thead>
              <tbody className="text-white/70">
                {[
                  ["Datos", "lo que recuerda", "consulta el historial real"],
                  ["Riesgo", "lo estima en texto", "lo calcula con el modelo"],
                  ["Pasos", "una respuesta", "encadena herramientas"],
                  ["Acciones", "ninguna", "propone planes con aprobación"],
                  ["Registro", "—", "trazas y auditoría"],
                ].map(([a, b, c]) => (
                  <tr key={a} className="border-t border-white/[0.06]">
                    <td className="py-1.5 pr-3 text-white/45">{a}</td>
                    <td className="py-1.5 pr-3">{b}</td>
                    <td className="py-1.5 text-white">{c}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Seccion>
      </div>
    </Entrada>
  );
}
