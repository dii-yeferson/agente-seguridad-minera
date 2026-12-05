"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Icono, LogoAgente, LogoApp, type NombreIcono } from "./Iconos";

export type Vista = "resumen" | "ranking" | "unidad" | "agente" | "planes" | "trazas" | "modelo" | "como-funciona";

export interface EntradaMenu {
  vista: Vista;
  titulo: string;
  icono: NombreIcono | "agente";
  grupo: string;
  descripcion: string;
}

export const MENU: EntradaMenu[] = [
  { vista: "resumen", titulo: "Resumen", icono: "resumen", grupo: "Análisis", descripcion: "Indicadores del trimestre" },
  { vista: "ranking", titulo: "Ranking de riesgo", icono: "ranking", grupo: "Análisis", descripcion: "Todas las unidades ordenadas por riesgo" },
  { vista: "unidad", titulo: "Unidad minera", icono: "unidad", grupo: "Análisis", descripcion: "Riesgo, historial, explicación y simulador" },
  { vista: "agente", titulo: "Agente de seguridad", icono: "agente", grupo: "Agente", descripcion: "Conversación con el agente" },
  { vista: "planes", titulo: "Planes y auditoría", icono: "planes", grupo: "Agente", descripcion: "Planes propuestos y decisiones" },
  { vista: "trazas", titulo: "Trazas", icono: "trazas", grupo: "Agente", descripcion: "Registro de cada respuesta del agente" },
  { vista: "modelo", titulo: "Modelo y umbral", icono: "modelo", grupo: "Modelo", descripcion: "Comparación de modelos y costos" },
  { vista: "como-funciona", titulo: "¿Por qué es un agente?", icono: "info", grupo: "Modelo", descripcion: "Cómo decide y actúa" },
];

interface Props {
  vista: Vista;
  onIr: (v: Vista) => void;
  plegado: boolean;
  onPlegar: () => void;
  abiertoMovil: boolean;
  onCerrarMovil: () => void;
  contadores: Partial<Record<Vista, number>>;
  nombreUnidad: string | null;
}

function Contenido({ vista, onIr, plegado, onPlegar, contadores, nombreUnidad }: Omit<Props, "abiertoMovil" | "onCerrarMovil">) {
  const grupos = [...new Set(MENU.map((m) => m.grupo))];
  return (
    <nav className="flex h-full flex-col">
      <div className={`flex items-center gap-3 px-3 pb-5 pt-1 ${plegado ? "justify-center" : ""}`}>
        <LogoApp tamano={38} />
        {!plegado && (
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold leading-tight">Seguridad Minera</p>
            <p className="truncate text-xs text-white/45">Priorización de inspecciones</p>
          </div>
        )}
      </div>

      <div className="scroll-fino flex-1 space-y-5 overflow-y-auto">
        {grupos.map((g) => (
          <div key={g}>
            {!plegado && <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/35">{g}</p>}
            <div className="space-y-1">
              {MENU.filter((m) => m.grupo === g).map((m) => {
                const activo = vista === m.vista;
                const n = contadores[m.vista];
                return (
                  <button
                    key={m.vista}
                    onClick={() => onIr(m.vista)}
                    title={plegado ? m.titulo : m.descripcion}
                    className={`group relative flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm transition ${
                      activo ? "bg-white/[0.12] text-white" : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                    } ${plegado ? "justify-center" : ""}`}
                  >
                    {activo && <motion.span layoutId="menu-activo" className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-[#0a84ff]" />}
                    {m.icono === "agente" ? <LogoAgente tamano={22} /> : <Icono nombre={m.icono} className="h-[20px] w-[20px] shrink-0" />}
                    {!plegado && (
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{m.titulo}</span>
                        {m.vista === "unidad" && nombreUnidad && <span className="block truncate text-[11px] text-white/40">{nombreUnidad}</span>}
                      </span>
                    )}
                    {n !== undefined && n > 0 && (
                      <span
                        className={`tabular rounded-full bg-white/12 px-1.5 text-[11px] font-semibold text-white/80 ${
                          plegado ? "absolute right-1 top-1 bg-[#ff453a] text-white" : ""
                        }`}
                      >
                        {n > 999 ? `${Math.floor(n / 1000)}k` : n}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <button
        onClick={onPlegar}
        className={`mt-3 hidden items-center gap-2 rounded-2xl px-3 py-2 text-xs text-white/45 hover:bg-white/[0.06] hover:text-white lg:flex ${
          plegado ? "justify-center" : ""
        }`}
        title={plegado ? "Desplegar menú" : "Plegar menú"}
      >
        <Icono nombre={plegado ? "desplegar" : "plegar"} className="h-4 w-4" />
        {!plegado && "Plegar menú"}
      </button>
    </nav>
  );
}

export default function MenuLateral(p: Props) {
  return (
    <>
      <aside
        className={`vidrio sticky top-3 hidden h-[calc(100vh-24px)] shrink-0 !rounded-[26px] p-3 transition-[width] duration-300 lg:block ${
          p.plegado ? "w-[76px]" : "w-[248px]"
        }`}
      >
        <Contenido {...p} />
      </aside>

      <AnimatePresence>
        {p.abiertoMovil && (
          <>
            <motion.div
              className="fixed inset-0 z-40 bg-black/55 backdrop-blur-sm lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={p.onCerrarMovil}
            />
            <motion.aside
              className="vidrio fixed inset-y-3 left-3 z-50 w-[260px] !rounded-[26px] !bg-[#0d1222]/90 p-3 lg:hidden"
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: "spring", stiffness: 300, damping: 32 }}
            >
              <Contenido
                {...p}
                plegado={false}
                onIr={(v) => {
                  p.onIr(v);
                  p.onCerrarMovil();
                }}
              />
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
