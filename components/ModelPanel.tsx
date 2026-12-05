"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useMemo, useState } from "react";
import { num, pct, soles } from "@/lib/formato";
import { NOMBRES_MODELO, type EvalModelo, type Metricas } from "@/lib/onnx";

const COLORES: Record<string, string> = { regresion_logistica: "#64d2ff", random_forest: "#bf5af2" };

function Segmentado<T extends string>({ opciones, valor, onCambio }: { opciones: [T, string][]; valor: T; onCambio: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-full bg-black/30 p-1 text-xs">
      {opciones.map(([v, t]) => (
        <button
          key={v}
          onClick={() => onCambio(v)}
          className={`rounded-full px-3 py-1 transition ${valor === v ? "bg-white text-black" : "text-white/65 hover:text-white"}`}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

function CurvaCosto({ m }: { m: Metricas }) {
  const W = 560;
  const H = 220;
  const P = { l: 52, r: 12, t: 12, b: 28 };
  const series = Object.entries(m.curva_umbral_validacion);
  const todos = series.flatMap(([, c]) => c.map((p) => p.costo_soles));
  const yMin = Math.min(...todos) * 0.97;
  const yMax = Math.max(...todos);
  const x = (u: number) => P.l + u * (W - P.l - P.r);
  const y = (c: number) => H - P.b - ((c - yMin) / (yMax - yMin || 1)) * (H - P.t - P.b);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
      {[0, 0.25, 0.5, 0.75, 1].map((f) => {
        const v = yMin + f * (yMax - yMin);
        return (
          <g key={f}>
            <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,0.07)" />
            <text x={P.l - 6} y={y(v)} fontSize="10" fill="rgba(255,255,255,0.45)" textAnchor="end" dominantBaseline="middle">
              {(v / 1e6).toFixed(1)}M
            </text>
          </g>
        );
      })}
      {[0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => (
        <text key={u} x={x(u)} y={H - 8} fontSize="10" fill="rgba(255,255,255,0.45)" textAnchor="middle">
          {u.toFixed(1)}
        </text>
      ))}
      {series.map(([nombre, c]) => (
        <path
          key={nombre}
          d={c.map((p, i) => `${i ? "L" : "M"}${x(p.umbral)},${y(p.costo_soles)}`).join(" ")}
          fill="none"
          stroke={COLORES[nombre] ?? "white"}
          strokeWidth={2.2}
        />
      ))}
      <line x1={x(m.umbral)} x2={x(m.umbral)} y1={P.t} y2={H - P.b} stroke="#ffd60a" strokeDasharray="4 4" />
      <text x={x(m.umbral) + 6} y={P.t + 10} fontSize="11" fill="#ffd60a">
        umbral elegido {m.umbral.toFixed(4)}
      </text>
    </svg>
  );
}

export default function ModelPanel({
  abierto,
  onCerrar,
  metricas: m,
  verificacion,
}: {
  abierto: boolean;
  onCerrar: () => void;
  metricas: Metricas;
  verificacion: { casos: number; diferenciaMax: number } | null;
}) {
  const [conjunto, setConjunto] = useState<"prueba" | "validacion">("prueba");
  const [umbral, setUmbral] = useState<"optimo" | "0_5">("optimo");
  const nombres = Object.keys(m.modelos);

  const filas: [string, (e: EvalModelo) => string][] = [
    ["Umbral", (e) => e.umbral.toFixed(4)],
    ["ROC-AUC", (e) => e.roc_auc.toFixed(3)],
    ["PR-AUC", (e) => e.pr_auc.toFixed(3)],
    ["Precisión", (e) => pct(e.precision)],
    ["Recall (sensibilidad)", (e) => pct(e.recall)],
    ["F1", (e) => e.f1.toFixed(3)],
    ["Inspecciones", (e) => num(e.inspecciones)],
    ["Accidentes no detectados (FN)", (e) => num(e.matriz_confusion.fn)],
    ["Costo esperado", (e) => soles(e.costo_total_soles)],
  ];

  const referencias = useMemo(() => {
    const elegido = m.modelos[m.modelo_elegido].prueba_umbral_optimo;
    const lista = [
      { nombre: `${NOMBRES_MODELO[m.modelo_elegido]} (umbral ${m.umbral.toFixed(4)})`, costo: elegido.costo_total_soles, insp: elegido.inspecciones, destacado: true },
      { nombre: "Práctica actual: trimestre anterior", costo: m.referencias_prueba.regla_trimestre_anterior?.costo_total_soles, insp: m.referencias_prueba.regla_trimestre_anterior?.inspecciones },
      { nombre: "Inspeccionar todas", costo: m.referencias_prueba.inspeccionar_todas?.costo_total_soles, insp: m.referencias_prueba.inspeccionar_todas?.inspecciones },
      { nombre: "No inspeccionar", costo: m.referencias_prueba.no_inspeccionar_ninguna?.costo_total_soles, insp: 0 },
    ].filter((r) => r.costo !== undefined) as { nombre: string; costo: number; insp: number; destacado?: boolean }[];
    return { lista, max: Math.max(...lista.map((r) => r.costo)) };
  }, [m]);

  const sens = m.sensibilidad_costos ?? [];
  const razones = [...new Set(sens.map((s) => s.razon))];
  const eficacias = [...new Set(sens.map((s) => s.eficacia))];

  return (
    <AnimatePresence>
      {abierto && (
        <>
          <motion.div
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCerrar}
          />
          <motion.aside
            className="vidrio scroll-fino fixed inset-y-3 right-3 z-50 w-[min(760px,calc(100vw-24px))] overflow-y-auto !rounded-[32px] !bg-[#0d1222]/85 p-7"
            initial={{ x: "105%" }}
            animate={{ x: 0 }}
            exit={{ x: "105%" }}
            transition={{ type: "spring", stiffness: 260, damping: 30 }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="titulo-panel">Elección del modelo según el negocio</p>
                <h2 className="mt-1 text-2xl font-semibold">
                  {NOMBRES_MODELO[m.modelo_elegido]} · umbral {m.umbral.toFixed(4)}
                </h2>
                <p className="mt-1 text-sm text-white/60">Criterio: {m.criterio_eleccion}.</p>
                {verificacion && (
                  <p className="mt-1 text-xs text-white/50">
                    <span className={verificacion.diferenciaMax < 1e-4 ? "text-[#30d158]" : "text-[#ff453a]"}>●</span> ONNX en el
                    navegador: {verificacion.casos} casos de verificación, diferencia máxima frente a scikit-learn{" "}
                    {verificacion.diferenciaMax.toExponential(1)}
                    {m.diferencia_onnx_sklearn !== undefined && ` (en Databricks: ${m.diferencia_onnx_sklearn.toExponential(1)})`}
                  </p>
                )}
              </div>
              <button onClick={onCerrar} className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-lg hover:bg-white/20">
                ✕
              </button>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-3 text-sm">
              {Object.entries(m.split).map(([k, s]) => (
                <div key={k} className="vidrio-suave px-4 py-3">
                  <p className="text-xs text-white/50">{{ entrenamiento: "Entrenamiento", validacion: "Validación", prueba: "Prueba" }[k] ?? k}</p>
                  <p className="font-semibold">{s.periodo}</p>
                  <p className="tabular text-xs text-white/55">
                    {num(s.filas)} filas · {pct(s.tasa_positivos)} positivos
                  </p>
                </div>
              ))}
            </div>

            <section className="mt-6">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">Comparación de los 2 modelos</h3>
                <div className="flex gap-2">
                  <Segmentado opciones={[["prueba", "Prueba"], ["validacion", "Validación"]]} valor={conjunto} onCambio={setConjunto} />
                  <Segmentado opciones={[["optimo", "Umbral óptimo"], ["0_5", "Umbral 0.5"]]} valor={umbral} onCambio={setUmbral} />
                </div>
              </div>
              <div className="vidrio-suave overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-white/55">
                      <th className="px-4 py-2.5 font-medium">Métrica</th>
                      {nombres.map((n) => (
                        <th key={n} className="px-4 py-2.5 text-right font-medium">
                          <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: COLORES[n] }} />
                          {NOMBRES_MODELO[n]}
                          {n === m.modelo_elegido && <span className="ml-1.5 rounded-full bg-[#ffd60a]/20 px-1.5 text-[10px] text-[#ffd60a]">elegido</span>}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map(([etq, f]) => (
                      <tr key={etq} className="border-t border-white/[0.06]">
                        <td className="px-4 py-2 text-white/70">{etq}</td>
                        {nombres.map((n) => {
                          const e = m.modelos[n][`${conjunto}_umbral_${umbral}` as keyof (typeof m.modelos)[string]] as EvalModelo;
                          return (
                            <td key={n} className="tabular px-4 py-2 text-right">
                              {f(e)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-white/45">
                Con umbral 0.5 el modelo elegido detecta solo el{" "}
                {pct(m.modelos[m.modelo_elegido].prueba_umbral_0_5.recall)} de los accidentes en prueba (frente a{" "}
                {pct(m.modelos[m.modelo_elegido].prueba_umbral_optimo.recall)} con el umbral óptimo): un accidente cuesta mucho más que una inspección, por eso
                el umbral se baja hasta el punto de mínimo costo.
              </p>
            </section>

            <section className="mt-6">
              <h3 className="mb-1 font-semibold">Costo esperado según el umbral (validación)</h3>
              <p className="mb-2 text-xs text-white/50">
                Matriz: TP = {soles(m.costos.matriz.TP)} · FP = {soles(m.costos.matriz.FP)} · FN = {soles(m.costos.matriz.FN)} · TN = S/ 0
              </p>
              <div className="vidrio-suave p-3">
                <CurvaCosto m={m} />
              </div>
            </section>

            <section className="mt-6">
              <h3 className="mb-3 font-semibold">Frente a las alternativas del área (periodo de prueba)</h3>
              <div className="space-y-2.5">
                {referencias.lista.map((r) => (
                  <div key={r.nombre}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className={r.destacado ? "font-semibold" : "text-white/70"}>{r.nombre}</span>
                      <span className="tabular text-white/70">
                        {soles(r.costo)} · {num(r.insp)} insp.
                      </span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
                      <motion.div
                        className="h-full rounded-full"
                        style={{ background: r.destacado ? "#30d158" : "rgba(255,255,255,0.35)" }}
                        initial={{ width: 0 }}
                        animate={{ width: `${(r.costo / referencias.max) * 100}%` }}
                        transition={{ duration: 0.8 }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {sens.length > 0 && (
              <section className="mt-6">
                <h3 className="font-semibold">Sensibilidad a los supuestos de costo</h3>
                <p className="mb-3 text-xs text-white/50">
                  Los costos son supuestos. Cada celda: umbral óptimo de {NOMBRES_MODELO[m.modelo_elegido]} y su
                  ahorro en prueba frente a la práctica actual; abajo, qué modelo tuvo menor costo en validación. Caso base: {soles(m.costos.costo_accidente_soles)} :{" "}
                  {soles(m.costos.costo_inspeccion_soles)}, eficacia {pct(m.costos.eficacia_inspeccion, 0)}.
                </p>
                <div className="vidrio-suave overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-white/55">
                        <th className="px-3 py-2 text-left font-medium">Razón accidente : inspección</th>
                        {eficacias.map((e) => (
                          <th key={e} className="px-3 py-2 text-center font-medium">
                            Eficacia {pct(e, 0)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {razones.map((r) => (
                        <tr key={r} className="border-t border-white/[0.06]">
                          <td className="px-3 py-2 text-white/70">{r}</td>
                          {eficacias.map((e) => {
                            const s = sens.find((x) => x.razon === r && x.eficacia === e)!;
                            const mejor = s.mejor_modelo_validacion;
                            const datos = s[m.modelo_elegido] as { umbral: number; costo_prueba_soles: number };
                            const ahorro = 1 - datos.costo_prueba_soles / s.prueba_regla_trimestre_anterior_soles;
                            return (
                              <td key={e} className={`px-3 py-2 text-center ${s.caso_base ? "bg-[#ffd60a]/10" : ""}`}>
                                <p className="tabular text-xs text-white/60">umbral {datos.umbral.toFixed(4)}</p>
                                <p className={`tabular font-semibold ${ahorro >= 0 ? "text-[#7ee2a0]" : "text-[#ff8a80]"}`}>
                                  {ahorro >= 0 ? "−" : "+"}
                                  {pct(Math.abs(ahorro), 1)} costo
                                </p>
                                <p className="text-[10px]" style={{ color: COLORES[mejor] }}>
                                  mejor: {NOMBRES_MODELO[mejor]}
                                </p>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            <section className="mt-6">
              <h3 className="mb-1 font-semibold">Importancia de variables ({m.importancias.tipo})</h3>
              <div className="mt-2 space-y-1.5">
                {Object.entries(m.importancias.valores)
                  .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
                  .map(([k, v]) => {
                    const max = Math.max(...Object.values(m.importancias.valores).map(Math.abs));
                    return (
                      <div key={k} className="grid grid-cols-[180px_1fr_60px] items-center gap-3 text-sm">
                        <span className="truncate text-white/70">{k}</span>
                        <div className="h-2 overflow-hidden rounded-full bg-white/10">
                          <div className="h-full rounded-full bg-[#bf5af2]" style={{ width: `${(Math.abs(v) / max) * 100}%` }} />
                        </div>
                        <span className="tabular text-right text-white/60">{v.toFixed(3)}</span>
                      </div>
                    );
                  })}
              </div>
            </section>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
