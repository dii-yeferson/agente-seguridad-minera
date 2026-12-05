"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { haceCuanto, horasRestantes, type Conversacion } from "@/lib/historialChat";
import type { Plan } from "@/lib/tools";
import ApprovalCard from "./ApprovalCard";
import { Icono, LogoAgente } from "./Iconos";

export type ItemChat =
  | { id: string; tipo: "usuario"; texto: string }
  | { id: string; tipo: "sistema"; texto: string }
  | { id: string; tipo: "agente"; texto: string; trazaId: string }
  | { id: string; tipo: "error"; texto: string; trazaId: string }
  | {
      id: string;
      tipo: "herramienta";
      nombre: string;
      args: unknown;
      estado: "ejecutando" | "ok" | "error";
      resultado?: unknown;
      error?: string;
      ms?: number;
    }
  | { id: string; tipo: "plan"; plan: Plan; trazaId: string; decision?: "APROBADO" | "RECHAZADO" };

const NOMBRE_HERRAMIENTA: Record<string, [string, string]> = {
  consultar_datos: ["Consultando datos", "DuckDB-WASM"],
  predecir: ["Prediciendo riesgo", "ONNX Runtime"],
  explicar_prediccion: ["Explicando la predicción", "ONNX Runtime"],
  simular_escenario: ["Simulando escenario", "ONNX Runtime"],
  proponer_plan_inspeccion: ["Preparando plan de inspección", "requiere aprobación"],
};

// Markdown mínimo: negritas, listas, tablas y saltos de línea.
function enLinea(texto: string): ReactNode[] {
  return texto.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((t, i) =>
    t.startsWith("**") ? (
      <b key={i}>{t.slice(2, -2)}</b>
    ) : t.startsWith("`") ? (
      <code key={i} className="rounded bg-black/30 px-1 text-[0.9em]">
        {t.slice(1, -1)}
      </code>
    ) : (
      <Fragment key={i}>{t}</Fragment>
    ),
  );
}

function Markdown({ texto }: { texto: string }) {
  const lineas = texto.split("\n");
  const bloques: ReactNode[] = [];
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const filas: string[][] = [];
      while (i < lineas.length && /^\s*\|.*\|\s*$/.test(lineas[i])) {
        if (!/^\s*\|[\s:|-]+\|\s*$/.test(lineas[i])) filas.push(lineas[i].trim().slice(1, -1).split("|").map((c) => c.trim()));
        i++;
      }
      i--;
      bloques.push(
        <div key={i} className="scroll-fino my-2 overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <tbody>
              {filas.map((f, j) => (
                <tr key={j} className={j === 0 ? "font-semibold text-white/80" : "border-t border-white/10"}>
                  {f.map((c, k) => (
                    <td key={k} className="tabular px-2 py-1">
                      {enLinea(c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    } else if (/^\s*([-*•]|\d+\.)\s+/.test(l)) {
      bloques.push(
        <p key={i} className="flex gap-2 pl-1">
          <span className="text-white/45">{l.trim().match(/^(\d+\.)/)?.[1] ?? "•"}</span>
          <span>{enLinea(l.replace(/^\s*([-*•]|\d+\.)\s+/, ""))}</span>
        </p>,
      );
    } else if (/^#{1,4}\s/.test(l)) {
      bloques.push(
        <p key={i} className="mt-1 font-semibold">
          {enLinea(l.replace(/^#+\s/, ""))}
        </p>,
      );
    } else if (l.trim()) {
      bloques.push(<p key={i}>{enLinea(l)}</p>);
    }
  }
  return <div className="space-y-1">{bloques}</div>;
}

function ChipHerramienta({ item, onVerMina }: { item: Extract<ItemChat, { tipo: "herramienta" }>; onVerMina: (id: string) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [titulo, motor] = NOMBRE_HERRAMIENTA[item.nombre] ?? [item.nombre, ""];
  const color = item.estado === "error" ? "#ff453a" : item.estado === "ok" ? "#30d158" : "#0a84ff";
  const args = item.args as { mine_id?: unknown } | null;
  const mineId = item.estado === "ok" && args && typeof args.mine_id === "string" ? args.mine_id.padStart(7, "0") : null;
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="max-w-[92%]">
      <button
        onClick={() => setAbierto((a) => !a)}
        title={motor}
        className="flex max-w-full items-center gap-2 overflow-hidden whitespace-nowrap rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs text-white/75 hover:bg-white/10"
      >
        {item.estado === "ejecutando" ? (
          <motion.span
            className="h-3 w-3 rounded-full border-2 border-white/20"
            style={{ borderTopColor: color }}
            animate={{ rotate: 360 }}
            transition={{ repeat: Infinity, duration: 0.8, ease: "linear" }}
          />
        ) : (
          <span className="h-2 w-2 rounded-full" style={{ background: color }} />
        )}
        <span className="font-medium">{titulo}</span>
        <code className="truncate text-white/40">{item.nombre}</code>
        {item.ms !== undefined && <span className="text-white/35">· {item.ms} ms</span>}
      </button>
      {mineId && (
        <button onClick={() => onVerMina(mineId)} className="ml-2 mt-1 text-[11px] text-[#64d2ff] hover:underline">
          Ver unidad {mineId} →
        </button>
      )}
      {item.estado === "error" && <p className="mt-1 pl-3 text-xs text-[#ff8a80]">{item.error}</p>}
      <AnimatePresence>
        {abierto && (
          <motion.pre
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="scroll-fino mt-1.5 max-h-60 overflow-auto rounded-2xl bg-black/40 p-3 text-[11px] leading-relaxed text-white/70"
          >
            {`argumentos: ${JSON.stringify(item.args, null, 2)}\n\nresultado: ${JSON.stringify(item.resultado ?? item.error ?? "…", null, 2)}`.slice(0, 6000)}
          </motion.pre>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

interface Props {
  items: ItemChat[];
  ocupado: boolean;
  llm: "desconocido" | "en_linea" | "sin_conexion";
  modeloLlm: string | null;
  sugerencias: string[];
  onEnviar: (texto: string) => void;
  onDecidir: (plan: Plan, d: "APROBADO" | "RECHAZADO", comentario: string) => void;
  onDescargarTraza: (id: string) => void;
  onDescargarTodo: () => void;
  onVerMina: (id: string) => void;
  /** "panel": columna lateral junto a cualquier vista; "pagina": vista "Agente de seguridad" del menú. */
  modo: "panel" | "pagina";
  onOcultar?: () => void;
  /** Conversaciones guardadas en este navegador (la actual incluida); se borran a las 24 h. */
  conversaciones: Conversacion[];
  conversacionActual: string;
  onNueva: () => void;
  onAbrir: (id: string) => void;
  onEliminar: (id: string) => void;
}

type PropsHistorial = Pick<Props, "conversaciones" | "conversacionActual" | "onNueva" | "onAbrir" | "onEliminar" | "ocupado"> & { onElegido?: () => void };

function ListaHistorial(p: PropsHistorial) {
  const [ahora] = useState(() => Date.now());
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-3 pb-2 pt-3">
        <button
          onClick={() => {
            p.onNueva();
            p.onElegido?.();
          }}
          disabled={p.ocupado}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-white py-2 text-sm font-medium text-black hover:bg-white/85 disabled:opacity-40"
        >
          <Icono nombre="nuevo" className="h-4 w-4" /> Nueva conversación
        </button>
        <p className="mt-3 flex items-center gap-1.5 px-1 text-[11px] text-white/45">
          <Icono nombre="historial" className="h-3.5 w-3.5 shrink-0" /> Se guardan en este navegador y se borran a las 24 h
        </p>
      </div>
      <div className="scroll-fino min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
        {p.conversaciones.length === 0 && <p className="px-3 py-6 text-center text-sm text-white/40">Aún no hay conversaciones.</p>}
        {p.conversaciones.map((c) => {
          const activa = c.id === p.conversacionActual;
          const preguntas = c.items.filter((x) => x.tipo === "usuario").length;
          return (
            <div key={c.id} className={`group flex items-center gap-1 rounded-2xl pr-1 transition ${activa ? "bg-white/[0.12]" : "hover:bg-white/[0.06]"}`}>
              <button
                disabled={p.ocupado || activa}
                onClick={() => {
                  p.onAbrir(c.id);
                  p.onElegido?.();
                }}
                className="min-w-0 flex-1 px-3 py-2 text-left disabled:cursor-default"
              >
                <span className="block truncate text-sm">{c.titulo}</span>
                <span className="block text-[11px] leading-snug text-white/40">
                  {haceCuanto(c.actualizada, ahora)} · {preguntas} pregunta{preguntas === 1 ? "" : "s"}
                  <span className="block">se borra en {horasRestantes(c, ahora)} h</span>
                </span>
              </button>
              <button
                onClick={() => p.onEliminar(c.id)}
                disabled={p.ocupado}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-white/35 opacity-0 hover:bg-white/10 hover:text-[#ff8a80] focus:opacity-100 group-hover:opacity-100 disabled:hidden"
                title="Eliminar conversación"
                aria-label="Eliminar conversación"
              >
                <Icono nombre="borrar" className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Dictado por voz con la Web Speech API del navegador (sin librerías).
interface ReconocimientoVoz {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
}
type ConstructorVoz = new () => ReconocimientoVoz;
const claseVoz = (): ConstructorVoz | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: ConstructorVoz; webkitSpeechRecognition?: ConstructorVoz };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

function useDictado(onTexto: (t: string) => void) {
  const [escuchando, setEscuchando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<ReconocimientoVoz | null>(null);
  const soportado = claseVoz() !== null;

  const alternar = () => {
    if (escuchando) {
      rec.current?.stop();
      return;
    }
    const Clase = claseVoz();
    if (!Clase) return;
    const r = new Clase();
    r.lang = "es-PE";
    r.interimResults = true;
    r.continuous = false;
    r.onresult = (e) => {
      let texto = "";
      for (let i = 0; i < e.results.length; i++) texto += e.results[i][0].transcript;
      onTexto(texto.trimStart());
    };
    r.onerror = (e) => setError(e.error === "not-allowed" ? "Permite el uso del micrófono en el navegador." : `Dictado: ${e.error}`);
    r.onend = () => setEscuchando(false);
    setError(null);
    rec.current = r;
    r.start();
    setEscuchando(true);
  };
  return { escuchando, soportado, error, alternar };
}

export default function AgentChat(p: Props) {
  const [texto, setTexto] = useState("");
  const fin = useRef<HTMLDivElement>(null);
  const voz = useDictado(setTexto);
  const [verHistorial, setVerHistorial] = useState(false);
  const pagina = p.modo === "pagina";
  const historialProps: PropsHistorial = {
    conversaciones: p.conversaciones,
    conversacionActual: p.conversacionActual,
    onNueva: p.onNueva,
    onAbrir: p.onAbrir,
    onEliminar: p.onEliminar,
    ocupado: p.ocupado,
  };

  useEffect(() => {
    fin.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [p.items, p.ocupado]);

  const enviar = (t: string) => {
    if (!t.trim() || p.ocupado) return;
    p.onEnviar(t.trim());
    setTexto("");
  };

  return (
    <aside
      className={`vidrio flex min-h-0 flex-col !rounded-[26px] ${
        p.modo === "panel" ? "h-[calc(100vh-24px)] w-full" : "mx-auto h-[calc(100vh-112px)] w-full max-w-[1240px]"
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <LogoAgente tamano={38} />
          <div className="min-w-0">
            <p className="truncate font-semibold">Agente de seguridad</p>
            <p className="truncate text-xs text-white/50">{p.modeloLlm ?? "LLM vía NVIDIA"} · 5 herramientas</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            onClick={() => setVerHistorial((v) => !v)}
            className={`relative grid h-8 w-8 place-items-center rounded-full hover:bg-white/10 hover:text-white ${
              verHistorial ? "bg-white/15 text-white" : "text-white/60"
            } ${pagina ? "lg:hidden" : ""}`}
            title="Historial de conversaciones (24 h)"
            aria-label="Historial de conversaciones"
          >
            <Icono nombre="historial" className="h-4 w-4" />
            {p.conversaciones.length > 0 && (
              <span className="tabular absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#0a84ff] px-1 text-[10px] font-semibold text-white">
                {p.conversaciones.length}
              </span>
            )}
          </button>
          <button
            onClick={p.onNueva}
            disabled={p.ocupado || p.items.length === 0}
            className="grid h-8 w-8 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white disabled:opacity-30"
            title="Nueva conversación"
            aria-label="Nueva conversación"
          >
            <Icono nombre="nuevo" className="h-4 w-4" />
          </button>
          <button
            onClick={p.onDescargarTodo}
            className="grid h-8 w-8 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"
            title="Descargar las trazas de la sesión"
          >
            <Icono nombre="descargar" className="h-4 w-4" />
          </button>
          {p.onOcultar && (
            <button onClick={p.onOcultar} className="grid h-8 w-8 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white" title="Ocultar el agente">
              <Icono nombre="cerrar" className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1">
        {pagina && (
          <div className="hidden w-[270px] shrink-0 border-r border-white/10 lg:block">
            <ListaHistorial {...historialProps} />
          </div>
        )}
        <AnimatePresence>
          {verHistorial && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className={`absolute inset-0 z-20 rounded-b-[26px] bg-[#0d1222]/[0.97] backdrop-blur-xl ${pagina ? "lg:hidden" : ""}`}
            >
              <ListaHistorial {...historialProps} onElegido={() => setVerHistorial(false)} />
            </motion.div>
          )}
        </AnimatePresence>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {p.llm === "sin_conexion" && (
            <div className="mx-4 mt-3 rounded-2xl border border-[#ff9f0a]/40 bg-[#ff9f0a]/10 px-4 py-2.5 text-xs text-[#ffd08a]">
              La capa conversacional no responde. El ranking, la predicción, la explicación y el simulador siguen
              funcionando porque corren en el navegador.
            </div>
          )}

          <div className="scroll-fino flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {p.items.length === 0 && (
              <div className="px-2 pt-6 text-center">
                <div className="mx-auto mb-3 w-fit">
                  <LogoAgente tamano={52} />
                </div>
                <p className="text-lg font-semibold">¿A dónde enviamos las inspecciones?</p>
                <p className="mt-1 text-sm text-white/55">Consulta, predice, explica, simula y propone planes. Escribe o dicta.</p>
                <p className="titulo-panel mb-2 mt-6 text-left">Preguntas sugeridas</p>
                <div className={`grid gap-2 text-left ${pagina ? "sm:grid-cols-2" : ""}`}>
                  {p.sugerencias.map((s, i) => (
                    <motion.button
                      key={s}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.05 * i }}
                      disabled={p.ocupado}
                      onClick={() => enviar(s)}
                      className="vidrio-suave flex items-center gap-3 px-3.5 py-2.5 text-left text-sm text-white/80 transition hover:border-white/25 hover:bg-white/[0.1] disabled:opacity-40"
                    >
                      <Icono nombre="chat" className="h-4 w-4 shrink-0 text-[#64d2ff]" />
                      <span className="min-w-0 flex-1">{s}</span>
                      <Icono nombre="flecha" className="h-3.5 w-3.5 shrink-0 text-white/35" />
                    </motion.button>
                  ))}
                </div>
              </div>
            )}
            {p.items.map((it) => {
              if (it.tipo === "usuario")
                return (
                  <motion.div key={it.id} initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} className="flex justify-end">
                    <div className="max-w-[85%] rounded-3xl rounded-br-lg bg-[#0a84ff] px-4 py-2.5 text-[15px] leading-snug shadow-lg shadow-blue-500/20">
                      {it.texto}
                    </div>
                  </motion.div>
                );
              if (it.tipo === "sistema")
                return (
                  <motion.p key={it.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center text-xs text-white/45">
                    {it.texto}
                  </motion.p>
                );
              if (it.tipo === "herramienta") return <ChipHerramienta key={it.id} item={it} onVerMina={p.onVerMina} />;
              if (it.tipo === "plan")
                return (
                  <ApprovalCard key={it.id} plan={it.plan} decision={it.decision} onDecidir={(d, c) => p.onDecidir(it.plan, d, c)} />
                );
              return (
                <motion.div key={it.id} initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} className="flex flex-col items-start">
                  <div
                    className={`max-w-[92%] rounded-3xl rounded-bl-lg px-4 py-2.5 text-[15px] leading-snug ${
                      it.tipo === "error" ? "border border-[#ff453a]/40 bg-[#ff453a]/10 text-[#ffb4ae]" : "bg-white/[0.09]"
                    }`}
                  >
                    {it.tipo === "error" ? it.texto : <Markdown texto={it.texto} />}
                  </div>
                  <button onClick={() => p.onDescargarTraza(it.trazaId)} className="mt-1 pl-3 text-[11px] text-white/35 hover:text-white/70">
                    ⤓ traza JSON
                  </button>
                </motion.div>
              );
            })}
            {p.ocupado && (
              <div className="flex w-fit gap-1.5 rounded-3xl rounded-bl-lg bg-white/[0.09] px-4 py-3.5">
                {[0, 1, 2].map((i) => (
                  <motion.span
                    key={i}
                    className="h-2 w-2 rounded-full bg-white/60"
                    animate={{ opacity: [0.3, 1, 0.3], y: [0, -3, 0] }}
                    transition={{ repeat: Infinity, duration: 1, delay: i * 0.15 }}
                  />
                ))}
              </div>
            )}
            <div ref={fin} />
          </div>

          <div className="border-t border-white/10 p-4">
            <div className={`scroll-fino mb-3 flex gap-2 overflow-x-auto pb-1 ${p.items.length === 0 ? "hidden" : ""}`}>
              {p.sugerencias.map((s) => (
                <button
                  key={s}
                  disabled={p.ocupado}
                  onClick={() => enviar(s)}
                  className="shrink-0 rounded-full border border-white/12 bg-white/[0.05] px-3 py-1.5 text-xs text-white/75 hover:bg-white/10 disabled:opacity-40"
                >
                  {s}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                enviar(texto);
              }}
              className="flex items-center gap-2 rounded-full border border-white/12 bg-black/25 py-1.5 pl-5 pr-1.5"
            >
              <input
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder={voz.escuchando ? "Escuchando…" : "Escribe o dicta tu pregunta…"}
                className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-white/35"
              />
              {voz.soportado && (
                <button
                  type="button"
                  onClick={voz.alternar}
                  className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-full transition ${
                    voz.escuchando ? "bg-[#ff453a] text-white" : "text-white/65 hover:bg-white/10 hover:text-white"
                  }`}
                  aria-label={voz.escuchando ? "Detener dictado" : "Dictar por voz"}
                  title={voz.escuchando ? "Detener dictado" : "Dictar por voz. Usa el reconocimiento de voz del navegador; en Chrome el audio se procesa en servidores de Google."}
                >
                  {voz.escuchando && <span className="absolute inset-0 animate-ping rounded-full bg-[#ff453a]/50" />}
                  <Icono nombre="mic" className="relative h-[18px] w-[18px]" />
                </button>
              )}
              <button
                type="submit"
                disabled={p.ocupado || !texto.trim()}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#0a84ff] text-lg font-bold disabled:opacity-35"
                aria-label="Enviar"
              >
                ↑
              </button>
            </form>
            {voz.error && <p className="mt-2 px-2 text-xs text-[#ff8a80]">{voz.error}</p>}
          </div>
        </div>
      </div>
    </aside>
  );
}
