"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import type { Plan } from "@/lib/tools";
import ApprovalCard from "./ApprovalCard";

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

function ChipHerramienta({ item }: { item: Extract<ItemChat, { tipo: "herramienta" }> }) {
  const [abierto, setAbierto] = useState(false);
  const [titulo, motor] = NOMBRE_HERRAMIENTA[item.nombre] ?? [item.nombre, ""];
  const color = item.estado === "error" ? "#ff453a" : item.estado === "ok" ? "#30d158" : "#0a84ff";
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
}

export default function AgentChat(p: Props) {
  const [texto, setTexto] = useState("");
  const fin = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fin.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [p.items, p.ocupado]);

  const enviar = (t: string) => {
    if (!t.trim() || p.ocupado) return;
    p.onEnviar(t.trim());
    setTexto("");
  };

  return (
    <aside className="vidrio flex h-[calc(100vh-140px)] min-h-[640px] flex-col xl:sticky xl:top-5">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-[#0a84ff] to-[#bf5af2] text-lg">
            ✦
          </div>
          <div>
            <p className="font-semibold">Agente de seguridad</p>
            <p className="text-xs text-white/50">{p.modeloLlm ?? "LLM vía NVIDIA"} · 5 herramientas</p>
          </div>
        </div>
        <button
          onClick={p.onDescargarTodo}
          className="rounded-full border border-white/15 px-3 py-1 text-xs text-white/70 hover:bg-white/10"
          title="Descargar las trazas de toda la sesión"
        >
          Trazas
        </button>
      </div>

      {p.llm === "sin_conexion" && (
        <div className="mx-4 mt-3 rounded-2xl border border-[#ff9f0a]/40 bg-[#ff9f0a]/10 px-4 py-2.5 text-xs text-[#ffd08a]">
          La capa conversacional no responde. El ranking, la predicción, la explicación y el simulador siguen
          funcionando porque corren en el navegador.
        </div>
      )}

      <div className="scroll-fino flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {p.items.length === 0 && (
          <div className="px-2 pt-6 text-center">
            <p className="text-lg font-semibold">¿A dónde enviamos las inspecciones?</p>
            <p className="mt-1 text-sm text-white/55">
              Pregunta por el historial, el riesgo de una unidad, un escenario hipotético o pide un plan de inspección.
            </p>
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
          if (it.tipo === "herramienta") return <ChipHerramienta key={it.id} item={it} />;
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
        <div className="scroll-fino mb-3 flex gap-2 overflow-x-auto pb-1">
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
            placeholder="Escribe tu pregunta…"
            className="flex-1 bg-transparent text-[15px] outline-none placeholder:text-white/35"
          />
          <button
            type="submit"
            disabled={p.ocupado || !texto.trim()}
            className="grid h-9 w-9 place-items-center rounded-full bg-[#0a84ff] text-lg font-bold disabled:opacity-35"
            aria-label="Enviar"
          >
            ↑
          </button>
        </form>
      </div>
    </aside>
  );
}
