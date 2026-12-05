"use client";

import { motion } from "framer-motion";
import { useMemo, useState } from "react";
import type { Mina } from "@/lib/datos";
import { colorRiesgo, num, pct } from "@/lib/formato";
import { Icono } from "./Iconos";

export interface FiltroRanking {
  texto?: string;
  estado?: string;
  soloSobreUmbral?: boolean;
}

interface Props {
  minas: Mina[];
  umbral: number;
  seleccion: string | null;
  onSeleccionar: (id: string) => void;
  /** "pagina": tabla completa con filtros; "lateral": lista compacta y plegable junto a la unidad. */
  variante: "pagina" | "lateral";
  filtroInicial?: FiltroRanking;
  plegado?: boolean;
  onPlegar?: (plegado: boolean) => void;
}

const POR_PAGINA = 50;

function Delta({ m }: { m: Mina }) {
  if (m.probPrev === null) return <span className="text-white/30">—</span>;
  const d = (m.prob - m.probPrev) * 100;
  return (
    <span className={`tabular ${d > 0.05 ? "text-[#ff453a]" : d < -0.05 ? "text-[#30d158]" : "text-white/40"}`}>
      {d > 0.05 ? "▲" : d < -0.05 ? "▼" : "●"} {Math.abs(d).toFixed(1)} pp
    </span>
  );
}

export default function MineRanking(p: Props) {
  const [texto, setTexto] = useState(p.filtroInicial?.texto ?? "");
  const [estado, setEstado] = useState(p.filtroInicial?.estado ?? "");
  const [soloSobre, setSoloSobre] = useState(p.filtroInicial?.soloSobreUmbral ?? false);
  const [limite, setLimite] = useState(POR_PAGINA);

  const estados = useMemo(() => [...new Set(p.minas.map((m) => m.estado_eeuu))].sort(), [p.minas]);
  const sobreUmbral = useMemo(() => p.minas.filter((m) => m.prob >= p.umbral).length, [p.minas, p.umbral]);

  const filtradas = useMemo(() => {
    const t = texto.trim().toLowerCase();
    return p.minas.filter(
      (m) =>
        (!t || m.mine_id.includes(t) || m.nombre_mina.toLowerCase().includes(t)) &&
        (!estado || m.estado_eeuu === estado) &&
        (!soloSobre || m.prob >= p.umbral),
    );
  }, [p.minas, p.umbral, texto, estado, soloSobre]);

  const filtros = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex min-w-[180px] flex-1 items-center gap-2 rounded-full border border-white/10 bg-black/25 px-3.5 py-2 focus-within:border-[#0a84ff]/70">
        <Icono nombre="buscar" className="h-4 w-4 text-white/40" />
        <input
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setLimite(POR_PAGINA);
          }}
          placeholder="Nombre o Mine ID"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/35"
        />
      </div>
      <select
        value={estado}
        onChange={(e) => setEstado(e.target.value)}
        className="rounded-full border border-white/10 bg-black/40 px-3 py-2 text-sm outline-none"
        aria-label="Filtrar por estado"
      >
        <option value="">Todos los estados</option>
        {estados.map((e) => (
          <option key={e}>{e}</option>
        ))}
      </select>
      <button
        onClick={() => setSoloSobre((s) => !s)}
        className={`rounded-full px-3 py-2 text-sm transition ${soloSobre ? "bg-[#ff453a] text-white" : "border border-white/10 bg-black/25 text-white/70 hover:bg-white/10"}`}
      >
        Sobre el umbral
      </button>
    </div>
  );

  if (p.variante === "lateral") {
    if (p.plegado)
      return (
        <button
          onClick={() => p.onPlegar?.(false)}
          className="vidrio hidden w-[52px] shrink-0 flex-col items-center gap-3 !rounded-[22px] py-4 text-white/60 hover:text-white xl:flex"
          title="Mostrar el ranking"
        >
          <Icono nombre="desplegar" className="h-4 w-4" />
          <span className="text-xs font-semibold tracking-wider [writing-mode:vertical-rl]">RANKING</span>
        </button>
      );
    return (
      <aside className="vidrio hidden max-h-[calc(100vh-120px)] w-[290px] shrink-0 flex-col !rounded-[24px] p-3 xl:sticky xl:top-[92px] xl:flex">
        <div className="flex items-center justify-between px-1.5 pb-2">
          <div className="min-w-0">
            <p className="titulo-panel">Ranking</p>
            <p className="truncate text-xs text-white/50">
              <b className="text-[#ff453a]">{num(sobreUmbral)}</b> sobre el umbral
            </p>
          </div>
          <button onClick={() => p.onPlegar?.(true)} className="grid h-8 w-8 place-items-center rounded-full hover:bg-white/10" title="Encoger el ranking">
            <Icono nombre="plegar" className="h-4 w-4" />
          </button>
        </div>
        <div className="mb-2 flex items-center gap-2 rounded-full border border-white/10 bg-black/25 px-3 py-1.5">
          <Icono nombre="buscar" className="h-3.5 w-3.5 text-white/40" />
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Filtrar"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/35"
          />
        </div>
        <div className="scroll-fino -mx-1 flex-1 space-y-1.5 overflow-y-auto px-1">
          {filtradas.slice(0, 60).map((m) => {
            const activa = m.mine_id === p.seleccion;
            return (
              <button
                key={m.mine_id}
                onClick={() => p.onSeleccionar(m.mine_id)}
                className={`flex w-full items-center gap-2.5 rounded-2xl border px-2.5 py-2 text-left transition ${
                  activa ? "border-[#0a84ff]/70 bg-[#0a84ff]/15" : "border-transparent hover:bg-white/[0.06]"
                }`}
              >
                <span className="tabular w-6 shrink-0 text-center text-xs text-white/40">{m.posicion}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{m.nombre_mina}</span>
                  <span className="block truncate text-[11px] text-white/40">
                    {m.mine_id} · {m.estado_eeuu}
                  </span>
                </span>
                <span className="tabular shrink-0 text-sm font-semibold" style={{ color: colorRiesgo(m.prob, p.umbral) }}>
                  {pct(m.prob)}
                </span>
              </button>
            );
          })}
        </div>
      </aside>
    );
  }

  return (
    <div className="vidrio min-w-0 p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <p className="text-sm text-white/60">
          <b className="text-[#ff453a]">{num(sobreUmbral)}</b> de {num(p.minas.length)} unidades superan el umbral de {pct(p.umbral, 2)} ·
          mostrando {num(Math.min(limite, filtradas.length))} de {num(filtradas.length)}
        </p>
      </div>
      {filtros}
      <div className="scroll-fino mt-4 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="text-xs text-white/45">
            <tr>
              <th className="px-3 py-2 font-medium">#</th>
              <th className="px-3 py-2 font-medium">Unidad</th>
              <th className="px-3 py-2 font-medium">Estado · tipo</th>
              <th className="px-3 py-2 text-right font-medium">Tasa 4 trim.</th>
              <th className="px-3 py-2 text-right font-medium">Acc. DP 4 trim.</th>
              <th className="px-3 py-2 font-medium">Probabilidad</th>
              <th className="px-3 py-2 text-right font-medium">vs. trim. anterior</th>
            </tr>
          </thead>
          <tbody>
            {filtradas.slice(0, limite).map((m, i) => {
              const color = colorRiesgo(m.prob, p.umbral);
              return (
                <motion.tr
                  key={m.mine_id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: Math.min(i * 0.01, 0.25) }}
                  onClick={() => p.onSeleccionar(m.mine_id)}
                  className="cursor-pointer border-t border-white/[0.06] hover:bg-white/[0.05]"
                >
                  <td className="tabular px-3 py-2.5 text-white/40">{m.posicion}</td>
                  <td className="max-w-[280px] px-3 py-2.5">
                    <p className="truncate font-medium">{m.nombre_mina}</p>
                    <p className="text-xs text-white/40">{m.mine_id}</p>
                  </td>
                  <td className="px-3 py-2.5 text-white/60">
                    {m.estado_eeuu} · {m.tipo_mina}
                  </td>
                  <td className="tabular px-3 py-2.5 text-right">{num(m.features.tasa_lesiones_4t, 2)}</td>
                  <td className="tabular px-3 py-2.5 text-right">{num(m.features.accidentes_dp_4t)}</td>
                  <td className="w-[200px] px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div className="h-full rounded-full" style={{ width: `${Math.min(m.prob * 100, 100)}%`, background: color }} />
                      </div>
                      <span className="tabular w-14 text-right font-semibold" style={{ color }}>
                        {pct(m.prob)}
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs">
                    <Delta m={m} />
                  </td>
                </motion.tr>
              );
            })}
          </tbody>
        </table>
        {filtradas.length === 0 && <p className="py-8 text-center text-sm text-white/45">Sin resultados</p>}
      </div>
      {limite < filtradas.length && (
        <button onClick={() => setLimite((l) => l + POR_PAGINA)} className="mt-3 w-full rounded-2xl bg-white/[0.06] py-2.5 text-sm text-white/70 hover:bg-white/10">
          Mostrar {Math.min(POR_PAGINA, filtradas.length - limite)} más
        </button>
      )}
    </div>
  );
}
