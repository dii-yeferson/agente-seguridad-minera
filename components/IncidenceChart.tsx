"use client";

import { motion } from "framer-motion";
import { useMemo, useState } from "react";
import type { PuntoMina, PuntoSector } from "@/lib/datos";
import { num } from "@/lib/formato";

const W = 760;
const H = 250;
const M = { t: 16, r: 16, b: 30, l: 46 };

interface Props {
  historia: PuntoMina[];
  sector: PuntoSector[];
  nombre: string;
}

export default function IncidenceChart({ historia, sector, nombre }: Props) {
  const [hover, setHover] = useState<number | null>(null);

  const g = useMemo(() => {
    if (sector.length === 0) return null;
    const q0 = sector[0].q_idx;
    const q1 = sector[sector.length - 1].q_idx;
    const porQ = new Map(historia.map((h) => [h.q_idx, h]));
    const yMax = Math.max(1, ...sector.map((s) => s.tasa), ...historia.map((h) => h.tasa_lesiones)) * 1.1;
    const x = (q: number) => M.l + ((q - q0) / Math.max(q1 - q0, 1)) * (W - M.l - M.r);
    const y = (v: number) => H - M.b - (v / yMax) * (H - M.t - M.b);
    const lineaSector = sector.map((s, i) => `${i ? "L" : "M"}${x(s.q_idx)},${y(s.tasa)}`).join(" ");
    const puntos = historia.filter((h) => h.q_idx >= q0);
    const lineaMina = puntos.map((h, i) => `${i ? "L" : "M"}${x(h.q_idx)},${y(h.tasa_lesiones)}`).join(" ");
    const area = puntos.length
      ? `${lineaMina} L${x(puntos[puntos.length - 1].q_idx)},${y(0)} L${x(puntos[0].q_idx)},${y(0)} Z`
      : "";
    const ticksY = [0, 0.25, 0.5, 0.75, 1].map((f) => f * yMax);
    const anios = sector.filter((s) => s.q_idx % 4 === 0 && (s.q_idx / 4) % 2 === 0);
    return { x, y, lineaSector, lineaMina, area, puntos, ticksY, anios, porQ, q0, q1 };
  }, [historia, sector]);

  if (!g) return null;
  const sel = hover === null ? null : sector.find((s) => s.q_idx === hover);
  const selMina = hover === null ? null : g.porQ.get(hover);

  return (
    <div className="vidrio p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="titulo-panel">Tasa de incidencia por trimestre</p>
          <p className="text-sm text-white/55">Lesiones por 200,000 horas-hombre</p>
        </div>
        <div className="flex gap-4 text-xs text-white/60">
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-5 rounded bg-[#0a84ff]" /> {nombre || "Unidad"}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-0 w-5 border-t-2 border-dashed border-white/60" /> Promedio del sector
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#ff453a]" /> Acc. con días perdidos
          </span>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          const q = Math.round(g.q0 + ((px - M.l) / (W - M.l - M.r)) * (g.q1 - g.q0));
          setHover(Math.min(Math.max(q, g.q0), g.q1));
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
              {num(t, t < 10 ? 1 : 0)}
            </text>
          </g>
        ))}
        {g.anios.map((s) => (
          <text key={s.q_idx} x={g.x(s.q_idx)} y={H - 10} fill="rgba(255,255,255,0.45)" fontSize="12" textAnchor="middle">
            {s.q_idx / 4}
          </text>
        ))}
        {g.area && <path d={g.area} fill="url(#areaMina)" />}
        <path d={g.lineaSector} fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth={1.8} strokeDasharray="5 5" />
        {g.lineaMina && (
          <motion.path
            key={g.lineaMina}
            d={g.lineaMina}
            fill="none"
            stroke="#0a84ff"
            strokeWidth={2.5}
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.1, ease: "easeInOut" }}
          />
        )}
        {g.puntos
          .filter((h) => h.accidentes_dp > 0)
          .map((h) => (
            <circle key={h.q_idx} cx={g.x(h.q_idx)} cy={g.y(h.tasa_lesiones)} r={4} fill="#ff453a" stroke="#0b1020" strokeWidth={1.5} />
          ))}
        {hover !== null && (
          <line x1={g.x(hover)} x2={g.x(hover)} y1={M.t} y2={H - M.b} stroke="rgba(255,255,255,0.25)" />
        )}
      </svg>
      <div className="mt-1 h-5 text-xs text-white/70">
        {sel && (
          <span className="tabular">
            <b>{sel.periodo}</b> · unidad:{" "}
            {selMina ? `${num(selMina.tasa_lesiones, 2)} (${selMina.lesiones} lesiones, ${selMina.accidentes_dp} con días perdidos)` : "sin actividad"}{" "}
            · sector: {num(sel.tasa, 2)}
          </span>
        )}
      </div>
    </div>
  );
}
