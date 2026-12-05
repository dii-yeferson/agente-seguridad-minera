"use client";

import { AnimatePresence, motion } from "framer-motion";
import { soles } from "@/lib/formato";

export interface EntradaAuditoria {
  id: string;
  fecha: string;
  usuario: string;
  plan_id: string;
  periodo_objetivo: string;
  decision: "APROBADO" | "RECHAZADO";
  comentario: string | null;
  unidades: string[];
  costo_inspecciones_soles: number;
  beneficio_neto_esperado_soles: number;
}

export default function AuditLog({
  entradas,
  onExportar,
  onMina,
}: {
  entradas: EntradaAuditoria[];
  onExportar: () => void;
  onMina?: (id: string) => void;
}) {
  return (
    <div className="vidrio p-5">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <p className="titulo-panel">Log de auditoría</p>
          <p className="text-sm text-white/55">Se registra solo tras la decisión del supervisor</p>
        </div>
        <button
          onClick={onExportar}
          disabled={entradas.length === 0}
          className="rounded-full border border-white/15 px-3 py-1 text-sm text-white/75 hover:bg-white/10 disabled:opacity-40"
        >
          Exportar JSON
        </button>
      </div>
      {entradas.length === 0 ? (
        <p className="vidrio-suave px-4 py-6 text-center text-sm text-white/45">Aún no hay decisiones registradas.</p>
      ) : (
        <div className="scroll-fino max-h-80 space-y-2 overflow-y-auto">
          <AnimatePresence initial={false}>
            {entradas.map((e) => {
              const ok = e.decision === "APROBADO";
              return (
                <motion.div
                  key={e.id}
                  layout
                  initial={{ opacity: 0, y: -12, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  className="vidrio-suave grid gap-1 px-4 py-3 text-sm md:grid-cols-[150px_1fr_auto] md:items-center md:gap-4"
                >
                  <span className="tabular text-white/55">
                    {new Date(e.fecha).toLocaleString("es-PE", { dateStyle: "short", timeStyle: "medium" })}
                  </span>
                  <span className="min-w-0">
                    <b>{e.plan_id}</b> · {e.unidades.length} unidades · {e.periodo_objetivo} · inspecciones{" "}
                    {soles(e.costo_inspecciones_soles)} · beneficio esperado {soles(e.beneficio_neto_esperado_soles)}
                    {e.comentario && <span className="block truncate text-white/50">“{e.comentario}”</span>}
                    {onMina && (
                      <span className="mt-1.5 flex flex-wrap gap-1">
                        {e.unidades.map((u) => {
                          const id = u.split(" · ")[0];
                          return (
                            <button
                              key={u}
                              onClick={() => onMina(id)}
                              title={u}
                              className="max-w-[180px] truncate rounded-full bg-white/[0.07] px-2 py-0.5 text-[11px] text-white/65 hover:bg-white/15 hover:text-white"
                            >
                              {u}
                            </button>
                          );
                        })}
                      </span>
                    )}
                  </span>
                  <span
                    className={`justify-self-start rounded-full px-3 py-1 text-xs font-semibold md:justify-self-end ${
                      ok ? "bg-[#30d158]/20 text-[#7ee2a0]" : "bg-[#ff453a]/20 text-[#ff8a80]"
                    }`}
                  >
                    {ok ? "✓ Aprobado" : "✕ Rechazado"} · {e.usuario}
                  </span>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
