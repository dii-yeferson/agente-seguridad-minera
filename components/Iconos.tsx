// Íconos de línea en SVG (sin librerías externas).
import type { SVGProps } from "react";

const RUTAS = {
  resumen: "M4 13h6V4H4v9Zm0 7h6v-5H4v5Zm10 0h6v-9h-6v9Zm0-16v5h6V4h-6Z",
  ranking: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  unidad: "M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  planes: "M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1Zm-3 2h12v14H6V6Zm3 7 2 2 4-4",
  trazas: "M7 3h7l5 5v13H7V3Zm7 0v5h5M10 13h6M10 17h6",
  modelo: "M4 20V10m6 10V4m6 16v-7m4 7H3",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-11v6m0-9h.01",
  buscar: "m20 20-4.3-4.3M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14Z",
  menu: "M4 7h16M4 12h16M4 17h16",
  plegar: "M15 6l-6 6 6 6",
  desplegar: "M9 6l6 6-6 6",
  abajo: "M6 9l6 6 6-6",
  cerrar: "M6 6l12 12M18 6 6 18",
  mic: "M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm6-3a6 6 0 0 1-12 0m6 6v3",
  expandir: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  contraer: "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5",
  descargar: "M12 4v11m0 0-4-4m4 4 4-4M5 20h14",
  chat: "M5 5h14v10H9l-4 4V5Z",
  flecha: "M5 12h14m-5-5 5 5-5 5",
  historial: "M3 12a9 9 0 1 0 2.6-6.4L3 8m0-5v5h5m4-1v5l3 2",
  nuevo: "M12 5v14M5 12h14",
  borrar: "M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3",
} as const;

export type NombreIcono = keyof typeof RUTAS;

export function Icono({ nombre, className = "h-5 w-5", ...p }: { nombre: NombreIcono } & SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden {...p}>
      <path d={RUTAS[nombre]} />
    </svg>
  );
}

/** Logo del agente: el mismo en el menú, la barra superior, el chat y la ficha "¿Por qué es un agente?". */
export function LogoAgente({ tamano = 40 }: { tamano?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#0a84ff] to-[#bf5af2] text-white shadow-lg shadow-violet-500/25"
      style={{ width: tamano, height: tamano, fontSize: tamano * 0.45 }}
      aria-hidden
    >
      ✦
    </span>
  );
}

/** Logo de la aplicación. */
export function LogoApp({ tamano = 40 }: { tamano?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#ff9f0a] to-[#ff453a] shadow-lg shadow-orange-500/30"
      style={{ width: tamano, height: tamano, fontSize: tamano * 0.5 }}
      aria-hidden
    >
      ⛑
    </span>
  );
}
