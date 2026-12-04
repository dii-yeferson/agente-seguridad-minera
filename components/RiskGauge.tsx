"use client";

import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import { useEffect } from "react";
import { colorRiesgo, pct } from "@/lib/formato";

const CX = 130;
const CY = 125;
const R = 100;
const INICIO = 150;
const BARRIDO = 240;

const punto = (grados: number, r = R) => {
  const a = (grados * Math.PI) / 180;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
};
const [x0, y0] = punto(INICIO);
const [x1, y1] = punto(INICIO + BARRIDO);
const ARCO = `M ${x0} ${y0} A ${R} ${R} 0 1 1 ${x1} ${y1}`;

export default function RiskGauge({ prob, umbral }: { prob: number; umbral: number }) {
  const valor = useMotionValue(0);
  const texto = useTransform(valor, (v) => pct(v));
  const color = colorRiesgo(prob, umbral);

  useEffect(() => {
    const c = animate(valor, prob, { duration: 1, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [prob, valor]);

  const angU = INICIO + BARRIDO * umbral;
  const [ux1, uy1] = punto(angU, R - 16);
  const [ux2, uy2] = punto(angU, R + 16);

  return (
    <div className="flex flex-col items-center">
      <p className="titulo-panel mb-1 text-center">Probabilidad de accidente con días perdidos</p>
      <svg viewBox="0 0 260 230" className="w-full max-w-[260px]">
        <defs>
          <filter id="brillo" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="6" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <path d={ARCO} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth={18} strokeLinecap="round" />
        <motion.path
          d={ARCO}
          fill="none"
          stroke={color}
          strokeWidth={18}
          strokeLinecap="round"
          filter="url(#brillo)"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: Math.max(prob, 0.005), stroke: color }}
          transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }}
        />
        <line x1={ux1} y1={uy1} x2={ux2} y2={uy2} stroke="white" strokeWidth={3} strokeLinecap="round">
          <title>Umbral de decisión</title>
        </line>
        <motion.text
          x={CX}
          y={CY + 4}
          textAnchor="middle"
          fill="white"
          fontSize="44"
          fontWeight="700"
          className="tabular"
        >
          {texto}
        </motion.text>
        <text x={CX} y={CY + 30} textAnchor="middle" fill="rgba(235,235,245,0.55)" fontSize="12">
          próximo trimestre
        </text>
      </svg>
      <span
        className="-mt-4 rounded-full px-4 py-1.5 text-sm font-semibold"
        style={{ background: `${color}22`, color, border: `1px solid ${color}55` }}
      >
        {prob >= umbral ? "Inspeccionar" : "Bajo el umbral"} · umbral {pct(umbral, 2)}
      </span>
    </div>
  );
}
