"use client";

import { motion } from "framer-motion";
import { useMemo, useState } from "react";
import type { Mina } from "@/lib/datos";
import { colorRiesgo, num, pct } from "@/lib/formato";

interface Props {
  minas: Mina[];
  umbral: number;
  seleccion: string | null;
  onSeleccionar: (id: string) => void;
}

export default function MineRanking({ minas, umbral, seleccion, onSeleccionar }: Props) {
  const [filtro, setFiltro] = useState("");
  const sobreUmbral = useMemo(() => minas.filter((m) => m.prob >= umbral).length, [minas, umbral]);

  const visibles = useMemo(() => {
    const f = filtro.trim().toLowerCase();
    const lista = f
      ? minas.filter(
          (m) =>
            m.mine_id.includes(f) || m.nombre_mina.toLowerCase().includes(f) || m.estado_eeuu.toLowerCase() === f,
        )
      : minas;
    return lista.slice(0, 40);
  }, [minas, filtro]);

  return (
    <aside className="vidrio flex max-h-[calc(100vh-140px)] min-h-[520px] flex-col p-4 xl:sticky xl:top-5">
      <div className="px-2 pb-3">
        <p className="titulo-panel">Ranking de riesgo</p>
        <p className="mt-1 text-sm text-white/60">
          <b className="text-[#ff453a]">{num(sobreUmbral)}</b> de {num(minas.length)} unidades superan el umbral de{" "}
          {pct(umbral, 2)}
        </p>
        <input
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          placeholder="Buscar por nombre, Mine ID o estado (WV)"
          className="mt-3 w-full rounded-2xl border border-white/10 bg-black/25 px-4 py-2.5 text-sm outline-none placeholder:text-white/35 focus:border-[#0a84ff]/70"
        />
      </div>
      <div className="scroll-fino -mx-1 flex-1 space-y-2 overflow-y-auto px-1">
        {visibles.map((m, i) => {
          const color = colorRiesgo(m.prob, umbral);
          const delta = m.probPrev === null ? null : (m.prob - m.probPrev) * 100;
          const activa = m.mine_id === seleccion;
          return (
            <motion.button
              key={m.mine_id}
              layout
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: Math.min(i * 0.015, 0.3) }}
              onClick={() => onSeleccionar(m.mine_id)}
              className={`w-full rounded-2xl border px-3.5 py-3 text-left transition ${
                activa
                  ? "border-[#0a84ff]/70 bg-[#0a84ff]/15 shadow-lg shadow-blue-500/10"
                  : "border-white/[0.06] bg-white/[0.035] hover:bg-white/[0.07]"
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="tabular w-7 text-center text-sm font-semibold text-white/40">{m.posicion}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-medium">{m.nombre_mina}</p>
                  <p className="truncate text-xs text-white/45">
                    {m.mine_id} · {m.estado_eeuu} · {m.tipo_mina}
                  </p>
                </div>
                <div className="text-right">
                  <p className="tabular text-lg font-semibold" style={{ color }}>
                    {pct(m.prob)}
                  </p>
                  {delta !== null && (
                    <p className={`tabular text-xs ${delta > 0.05 ? "text-[#ff453a]" : delta < -0.05 ? "text-[#30d158]" : "text-white/40"}`}>
                      {delta > 0.05 ? "▲" : delta < -0.05 ? "▼" : "●"} {Math.abs(delta).toFixed(1)} pp
                    </p>
                  )}
                </div>
              </div>
              <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: color }}
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(m.prob * 100, 100)}%` }}
                  transition={{ duration: 0.7, ease: "easeOut" }}
                />
              </div>
            </motion.button>
          );
        })}
        {visibles.length === 0 && <p className="px-2 py-6 text-center text-sm text-white/45">Sin resultados</p>}
      </div>
    </aside>
  );
}
