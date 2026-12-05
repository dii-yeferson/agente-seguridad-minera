"use client";

import { useEffect, useMemo, useState } from "react";
import type { Contexto, Mina } from "@/lib/datos";
import { colorRiesgo, num, pct } from "@/lib/formato";
import { ETIQUETAS } from "@/lib/onnx";
import { simular } from "@/lib/tools";

const VARIABLES = ["empleados_prom", "tasa_lesiones_4t", "tasa_lesiones_12t", "accidentes_dp_4t", "dias_perdidos_4t"];

export default function ScenarioSimulator({ ctx, mina }: { ctx: Contexto; mina: Mina }) {
  const base = useMemo(() => Object.fromEntries(VARIABLES.map((v) => [v, mina.features[v]])), [mina]);
  const [valores, setValores] = useState<Record<string, number>>(base);
  const [salida, setSalida] = useState<{ clave: string; prob?: number; notas: string[]; error?: string } | null>(null);

  const cambios = useMemo(
    () => Object.fromEntries(Object.entries(valores).filter(([k, v]) => v !== base[k])),
    [valores, base],
  );

  const clave = JSON.stringify(cambios);
  useEffect(() => {
    if (Object.keys(cambios).length === 0) return;
    let vigente = true;
    simular(ctx, mina, cambios)
      .then((r) => vigente && setSalida({ clave, prob: r.prob, notas: r.notas }))
      .catch((e) => vigente && setSalida({ clave, notas: [], error: e instanceof Error ? e.message : String(e) }));
    return () => {
      vigente = false;
    };
  }, [cambios, clave, ctx, mina]);

  const vigente = salida && salida.clave === clave && Object.keys(cambios).length > 0 ? salida : null;
  const resultado = vigente && vigente.prob !== undefined ? vigente : null;
  const error = vigente?.error ?? null;

  const { umbral, rangos } = ctx.metricas;
  const prob = resultado?.prob ?? mina.prob;
  const delta = (prob - mina.prob) * 100;

  return (
    <div className="vidrio p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="titulo-panel">Simulador de escenarios</p>
          <p className="text-sm text-white/55">Mueve las variables y el modelo recalcula el riesgo en el navegador</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-xs text-white/50">Actual → escenario</p>
            <p className="tabular text-2xl font-semibold">
              <span className="text-white/55">{pct(mina.prob)}</span> →{" "}
              <span style={{ color: colorRiesgo(prob, umbral) }}>{pct(prob)}</span>
            </p>
          </div>
          <span
            className={`tabular rounded-full px-3 py-1 text-sm font-semibold ${
              Math.abs(delta) < 0.05 ? "bg-white/10 text-white/60" : delta > 0 ? "bg-[#ff453a]/20 text-[#ff8a80]" : "bg-[#30d158]/20 text-[#7ee2a0]"
            }`}
          >
            {delta >= 0 ? "+" : "−"}
            {Math.abs(delta).toFixed(1)} pp
          </span>
          <button
            onClick={() => setValores(base)}
            className="rounded-full border border-white/15 px-3 py-1 text-sm text-white/75 hover:bg-white/10"
          >
            Restablecer
          </button>
        </div>
      </div>
      <div className="grid gap-x-8 gap-y-4 md:grid-cols-2 2xl:grid-cols-1">
        {VARIABLES.map((v) => {
          const max = Math.max(rangos[v]?.p99 ?? 1, base[v] * 2, v === "accidentes_dp_4t" ? 10 : 1);
          const paso = v === "accidentes_dp_4t" || v === "empleados_prom" || v === "dias_perdidos_4t" ? 1 : 0.1;
          return (
            <label key={v} className="block">
              <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate text-white/75">{ETIQUETAS[v]}</span>
                <span className="tabular font-semibold">
                  {num(valores[v], paso < 1 ? 2 : 0)}
                  {valores[v] !== base[v] && <span className="ml-1 text-xs text-white/40">({num(base[v], paso < 1 ? 2 : 0)})</span>}
                </span>
              </div>
              <input
                type="range"
                className="deslizador w-full"
                min={0}
                max={Math.ceil(max)}
                step={paso}
                value={valores[v]}
                onChange={(e) => setValores((x) => ({ ...x, [v]: Number(e.target.value) }))}
              />
            </label>
          );
        })}
      </div>
      {(error || resultado?.notas.length) && (
        <p className={`mt-3 text-xs ${error ? "text-[#ff8a80]" : "text-white/45"}`}>{error ?? resultado?.notas.join(" · ")}</p>
      )}
    </div>
  );
}
