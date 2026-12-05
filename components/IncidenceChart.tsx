"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useMemo, useState } from "react";
import type { PuntoMina, PuntoSector } from "@/lib/datos";
import { num } from "@/lib/formato";

const W = 760;
const M = { t: 14, r: 14, b: 28, l: 52 };

type Metrica = "tasa" | "accidentes" | "horas";
type Rango = "todo" | "5" | "2";

const METRICAS: [Metrica, string][] = [
  ["tasa", "Tasa de lesiones"],
  ["accidentes", "Acc. con días perdidos"],
  ["horas", "Horas-hombre"],
];
const RANGOS: [Rango, string][] = [
  ["todo", "Todo"],
  ["5", "5 años"],
  ["2", "2 años"],
];

interface Props {
  historia: PuntoMina[];
  sector: PuntoSector[];
  nombre: string;
  alto?: number;
  /** Se llama al hacer clic en el gráfico (la vista de la unidad lo usa para encoger el ranking). */
  onInteraccion?: () => void;
  /** Solo la serie del sector (vista Resumen). */
  soloSector?: boolean;
}

function Segmentado<T extends string>({ opciones, valor, onCambio }: { opciones: [T, string][]; valor: T; onCambio: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-full bg-black/30 p-1 text-xs">
      {opciones.map(([v, t]) => (
        <button key={v} onClick={() => onCambio(v)} className={`rounded-full px-2.5 py-1 transition ${valor === v ? "bg-white text-black" : "text-white/60 hover:text-white"}`}>
          {t}
        </button>
      ))}
    </div>
  );
}

export default function IncidenceChart({ historia, sector, nombre, alto = 250, onInteraccion, soloSector = false }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const [fijado, setFijado] = useState<number | null>(null);
  const [metrica, setMetrica] = useState<Metrica>("tasa");
  const [rango, setRango] = useState<Rango>("todo");
  const H = alto;

  const g = useMemo(() => {
    if (sector.length === 0) return null;
    const qFin = sector[sector.length - 1].q_idx;
    const q0 = rango === "todo" ? sector[0].q_idx : Math.max(sector[0].q_idx, qFin - Number(rango) * 4 + 1);
    const q1 = qFin;
    const sec = sector.filter((s) => s.q_idx >= q0);
    const porQ = new Map(historia.map((h) => [h.q_idx, h]));
    const puntos = historia.filter((h) => h.q_idx >= q0);
    const valor = (h: PuntoMina) => (metrica === "tasa" ? h.tasa_lesiones : metrica === "accidentes" ? h.accidentes_dp : h.horas_trabajadas);
    const yMax =
      Math.max(metrica === "tasa" ? 1 : 1, ...(metrica === "tasa" ? sec.map((s) => s.tasa) : []), ...puntos.map(valor)) * 1.12;
    const x = (q: number) => M.l + ((q - q0) / Math.max(q1 - q0, 1)) * (W - M.l - M.r);
    const y = (v: number) => H - M.b - (v / yMax) * (H - M.t - M.b);
    const ancho = Math.max(2, ((W - M.l - M.r) / Math.max(q1 - q0 + 1, 1)) * 0.6);
    const lineaSector = sec.map((s, i) => `${i ? "L" : "M"}${x(s.q_idx)},${y(s.tasa)}`).join(" ");
    const lineaMina = puntos.map((h, i) => `${i ? "L" : "M"}${x(h.q_idx)},${y(valor(h))}`).join(" ");
    const area = puntos.length ? `${lineaMina} L${x(puntos[puntos.length - 1].q_idx)},${y(0)} L${x(puntos[0].q_idx)},${y(0)} Z` : "";
    const ticksY = [0, 0.25, 0.5, 0.75, 1].map((f) => f * yMax);
    const paso = q1 - q0 > 24 ? 8 : 4;
    const anios = sec.filter((s) => s.q_idx % 4 === 0 && (s.q_idx / 4) % (paso / 4) === 0);
    return { x, y, lineaSector, lineaMina, area, puntos, ticksY, anios, porQ, q0, q1, valor, ancho, sec };
  }, [historia, sector, metrica, rango, H]);

  if (!g) return null;
  const qSel = hover ?? fijado;
  const sel = qSel === null ? null : sector.find((s) => s.q_idx === qSel);
  const selMina = qSel === null ? null : g.porQ.get(qSel);
  const det = fijado === null ? null : { s: sector.find((s) => s.q_idx === fijado), h: g.porQ.get(fijado) };
  const qDe = (clientX: number, r: DOMRect) => {
    const px = ((clientX - r.left) / r.width) * W;
    return Math.min(Math.max(Math.round(g.q0 + ((px - M.l) / (W - M.l - M.r)) * (g.q1 - g.q0)), g.q0), g.q1);
  };
  const fmtY = (t: number) => (metrica === "horas" ? (t >= 1e6 ? `${num(t / 1e6, 1)}M` : t >= 1e3 ? `${num(t / 1e3, 0)}k` : num(t)) : num(t, t < 10 && metrica === "tasa" ? 1 : 0));

  return (
    <div className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {soloSector ? <span /> : <Segmentado opciones={METRICAS} valor={metrica} onCambio={setMetrica} />}
        <Segmentado opciones={RANGOS} valor={rango} onCambio={setRango} />
      </div>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/60">
        {!soloSector && (
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="h-0.5 w-5 shrink-0 rounded bg-[#0a84ff]" /> <span className="truncate">{nombre || "Unidad"}</span>
          </span>
        )}
        {metrica === "tasa" && (
          <span className="flex items-center gap-1.5">
            <span className="h-0 w-5 border-t-2 border-dashed border-white/60" /> Sector
          </span>
        )}
        {metrica === "tasa" && !soloSector && (
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#ff453a]" /> Trimestre con acc. con días perdidos
          </span>
        )}
        <span className="text-white/35">Clic en el gráfico para fijar un trimestre</span>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full cursor-crosshair select-none"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => setHover(qDe(e.clientX, e.currentTarget.getBoundingClientRect()))}
        onClick={(e) => {
          const q = qDe(e.clientX, e.currentTarget.getBoundingClientRect());
          setFijado((f) => (f === q ? null : q));
          onInteraccion?.();
        }}
      >
        <defs>
          <linearGradient id="areaMina" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#0a84ff" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#0a84ff" stopOpacity="0" />
          </linearGradient>
        </defs>
        {g.ticksY.map((t) => (
          <g key={t}>
            <line x1={M.l} x2={W - M.r} y1={g.y(t)} y2={g.y(t)} stroke="rgba(255,255,255,0.07)" />
            <text x={M.l - 8} y={g.y(t)} fill="rgba(255,255,255,0.45)" fontSize="12" textAnchor="end" dominantBaseline="middle">
              {fmtY(t)}
            </text>
          </g>
        ))}
        {g.anios.map((s) => (
          <text key={s.q_idx} x={g.x(s.q_idx)} y={H - 8} fill="rgba(255,255,255,0.45)" fontSize="12" textAnchor="middle">
            {s.q_idx / 4}
          </text>
        ))}

        {metrica === "tasa" ? (
          <>
            {g.area && <path d={g.area} fill="url(#areaMina)" />}
            <path d={g.lineaSector} fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth={1.8} strokeDasharray="5 5" />
            {g.lineaMina && (
              <motion.path
                key={`${g.lineaMina}`}
                d={g.lineaMina}
                fill="none"
                stroke="#0a84ff"
                strokeWidth={2.5}
                strokeLinejoin="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.9, ease: "easeInOut" }}
              />
            )}
            {g.puntos
              .filter((h) => h.accidentes_dp > 0)
              .map((h) => (
                <circle key={h.q_idx} cx={g.x(h.q_idx)} cy={g.y(h.tasa_lesiones)} r={4} fill="#ff453a" stroke="#0b1020" strokeWidth={1.5} />
              ))}
          </>
        ) : (
          g.puntos.map((h) => (
            <motion.rect
              key={h.q_idx}
              x={g.x(h.q_idx) - g.ancho / 2}
              width={g.ancho}
              rx={Math.min(3, g.ancho / 2)}
              fill={metrica === "accidentes" ? "#ff453a" : "#0a84ff"}
              fillOpacity={fijado === h.q_idx ? 1 : 0.75}
              initial={{ y: g.y(0), height: 0 }}
              animate={{ y: g.y(g.valor(h)), height: g.y(0) - g.y(g.valor(h)) }}
              transition={{ duration: 0.5 }}
            />
          ))
        )}

        {qSel !== null && <line x1={g.x(qSel)} x2={g.x(qSel)} y1={M.t} y2={H - M.b} stroke="rgba(255,255,255,0.28)" />}
        {fijado !== null && (
          <g>
            <line x1={g.x(fijado)} x2={g.x(fijado)} y1={M.t} y2={H - M.b} stroke="#ffd60a" strokeDasharray="3 3" />
            {g.porQ.get(fijado) && (
              <circle cx={g.x(fijado)} cy={g.y(g.valor(g.porQ.get(fijado)!))} r={6} fill="#ffd60a" stroke="#0b1020" strokeWidth={2} />
            )}
          </g>
        )}
      </svg>

      <div className="mt-1 h-5 truncate text-xs text-white/65">
        {sel && hover !== null && (
          <span className="tabular">
            <b>{sel.periodo}</b> · unidad: {selMina ? `${num(selMina.tasa_lesiones, 2)} (${selMina.lesiones} lesiones, ${selMina.accidentes_dp} con días perdidos)` : "sin actividad"} · sector:{" "}
            {num(sel.tasa, 2)}
          </span>
        )}
      </div>

      <AnimatePresence>
        {det?.s && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="mt-3 rounded-2xl border border-[#ffd60a]/30 bg-[#ffd60a]/[0.06] p-4"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm">
                Trimestre fijado: <b>{det.s.periodo}</b>
              </p>
              <button onClick={() => setFijado(null)} className="rounded-full px-2.5 py-0.5 text-xs text-white/60 hover:bg-white/10">
                Quitar ✕
              </button>
            </div>
            {det.h ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {[
                  ["Tasa unidad", num(det.h.tasa_lesiones, 2)],
                  ["Tasa sector", num(det.s.tasa, 2)],
                  ["Lesiones", num(det.h.lesiones)],
                  ["Acc. con días perdidos", num(det.h.accidentes_dp)],
                  ["Horas-hombre", num(det.h.horas_trabajadas)],
                ].map(([k, v]) => (
                  <div key={k} className="min-w-0 rounded-xl bg-black/25 px-3 py-2">
                    <p className="truncate text-[11px] text-white/50" title={k}>
                      {k}
                    </p>
                    <p className="tabular truncate text-base font-semibold">{v}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-white/55">La unidad no reportó horas-hombre ese trimestre. Tasa del sector: {num(det.s.tasa, 2)}.</p>
            )}
            {det.h && det.s.tasa > 0 && (
              <p className="mt-2 text-xs text-white/55">
                La tasa de la unidad fue {num(det.h.tasa_lesiones / det.s.tasa, 1)} veces la del sector.
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
