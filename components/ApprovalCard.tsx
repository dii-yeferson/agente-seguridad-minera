"use client";

import { motion } from "framer-motion";
import { useState } from "react";
import { pct, soles } from "@/lib/formato";
import type { Plan } from "@/lib/tools";

interface Props {
  plan: Plan;
  decision?: "APROBADO" | "RECHAZADO";
  onDecidir: (d: "APROBADO" | "RECHAZADO", comentario: string) => void;
}

export default function ApprovalCard({ plan, decision, onDecidir }: Props) {
  const [comentario, setComentario] = useState("");
  const pendiente = !decision;
  return (
    <motion.div
      initial={{ opacity: 0, x: 60, scale: 0.96 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
      className={`overflow-hidden rounded-3xl border ${
        pendiente
          ? "border-[#ffd60a]/50 bg-gradient-to-b from-[#ffd60a]/[0.12] to-white/[0.04] shadow-xl shadow-yellow-500/10"
          : decision === "APROBADO"
            ? "border-[#30d158]/40 bg-[#30d158]/[0.08]"
            : "border-[#ff453a]/40 bg-[#ff453a]/[0.08]"
      }`}
    >
      <div className="px-5 pt-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#ffd60a]">
            {pendiente ? "Requiere tu aprobación" : decision === "APROBADO" ? "Plan aprobado" : "Plan rechazado"}
          </p>
          <span className="text-xs text-white/45">{plan.plan_id}</span>
        </div>
        <h3 className="mt-1 text-lg font-semibold">
          Plan de inspección · {plan.items.length} unidades · {plan.periodo_objetivo}
        </h3>
        <p className="mt-1 text-sm text-white/60">{plan.criterio}</p>
      </div>
      <div className="scroll-fino mt-3 max-h-56 overflow-y-auto px-3">
        {plan.items.map((i) => (
          <div key={i.mine_id} className="flex items-center gap-3 rounded-xl px-2 py-1.5 text-sm hover:bg-white/5">
            <span className="tabular w-5 text-white/40">{i.posicion}</span>
            <span className="min-w-0 flex-1 truncate">
              {i.nombre_mina} <span className="text-white/40">· {i.mine_id} · {i.estado_eeuu}</span>
            </span>
            <span className={`tabular font-semibold ${i.probabilidad >= plan.umbral ? "text-[#ff6961]" : "text-[#ffd60a]"}`}>
              {pct(i.probabilidad)}
            </span>
          </div>
        ))}
      </div>
      <div className="mx-5 mt-3 grid grid-cols-3 gap-2 text-center">
        {[
          ["Costo inspecciones", soles(plan.costo_inspecciones_soles)],
          ["Costo evitado esperado", soles(plan.costo_evitado_esperado_soles)],
          ["Beneficio neto", soles(plan.beneficio_neto_esperado_soles)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl bg-black/20 px-2 py-2">
            <p className="text-[11px] leading-tight text-white/50">{k}</p>
            <p className="tabular mt-0.5 text-sm font-semibold">{v}</p>
          </div>
        ))}
      </div>
      {pendiente ? (
        <div className="p-5 pt-3">
          <input
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            placeholder="Comentario para el registro (opcional)"
            className="mb-3 w-full rounded-2xl border border-white/10 bg-black/25 px-4 py-2 text-sm outline-none placeholder:text-white/35 focus:border-white/30"
          />
          <div className="grid grid-cols-2 gap-3">
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={() => onDecidir("RECHAZADO", comentario)}
              className="rounded-2xl bg-[#ff453a] py-3 text-base font-semibold text-white shadow-lg shadow-red-500/25"
            >
              ✕ Rechazar
            </motion.button>
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={() => onDecidir("APROBADO", comentario)}
              className="rounded-2xl bg-[#30d158] py-3 text-base font-semibold text-black shadow-lg shadow-green-500/25"
            >
              ✓ Aprobar
            </motion.button>
          </div>
        </div>
      ) : (
        <p className="px-5 py-4 text-sm text-white/65">Decisión registrada en el log de auditoría.</p>
      )}
    </motion.div>
  );
}
