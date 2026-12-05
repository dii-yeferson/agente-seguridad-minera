"use client";

import { motion } from "framer-motion";
import { useState } from "react";
import { num } from "@/lib/formato";
import type { Contribucion } from "@/lib/tools";

export default function ExplanationPanel({ contribuciones }: { contribuciones: Contribucion[] | null }) {
  const [todas, setTodas] = useState(false);
  const max = Math.max(0.5, ...(contribuciones ?? []).map((c) => Math.abs(c.efecto_pp)));
  return (
    <div>
      {!contribuciones ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-7 animate-pulse rounded-xl bg-white/[0.06]" />
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {contribuciones.slice(0, todas ? undefined : 5).map((c, i) => {
            const positivo = c.efecto_pp >= 0;
            const ancho = (Math.abs(c.efecto_pp) / max) * 50;
            return (
              <div
                key={c.variable}
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_48px] items-center gap-3"
                title={c.coeficiente !== undefined ? `Coeficiente ${c.coeficiente.toFixed(3)} · aporte ${c.contribucion_logodds?.toFixed(2)} log-odds` : undefined}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm">{c.etiqueta}</p>
                  <p className="tabular truncate text-xs text-white/45">
                    {num(c.valor, c.valor % 1 ? 2 : 0)} · mediana {num(c.mediana_sector, c.mediana_sector % 1 ? 2 : 0)}
                  </p>
                </div>
                <div className="relative h-7">
                  <div className="absolute inset-y-0 left-1/2 w-px bg-white/20" />
                  <motion.div
                    className="absolute top-1 h-5 rounded-md"
                    style={{
                      background: positivo ? "linear-gradient(90deg,#ff453a99,#ff453a)" : "linear-gradient(270deg,#30d15899,#30d158)",
                      [positivo ? "left" : "right"]: "50%",
                    }}
                    initial={{ width: 0 }}
                    animate={{ width: `${ancho}%` }}
                    transition={{ duration: 0.6, delay: i * 0.05, ease: "easeOut" }}
                  />
                </div>
                <span className="tabular text-right text-sm font-semibold" style={{ color: positivo ? "#ff8a80" : "#7ee2a0" }}>
                  {positivo ? "+" : "−"}
                  {Math.abs(c.efecto_pp).toFixed(1)}
                </span>
              </div>
            );
          })}
          {contribuciones.length > 5 && (
            <button onClick={() => setTodas((x) => !x)} className="pt-1 text-xs text-[#64d2ff] hover:underline">
              {todas ? "Ver solo las 5 principales" : `Ver las ${contribuciones.length} variables`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
