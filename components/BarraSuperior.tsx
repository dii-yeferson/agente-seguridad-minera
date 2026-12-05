"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Mina } from "@/lib/datos";
import { colorRiesgo, pct } from "@/lib/formato";
import { Icono, LogoAgente } from "./Iconos";
import { MENU, type Vista } from "./MenuLateral";

interface Props {
  vista: Vista;
  minas: Mina[];
  umbral: number;
  modelo: string;
  periodoActual: string;
  periodoPredicho: string;
  llm: "desconocido" | "en_linea" | "sin_conexion";
  agenteVisible: boolean;
  ocupado: boolean;
  onAbrirMenu: () => void;
  onIr: (v: Vista) => void;
  onMina: (id: string) => void;
  onAlternarAgente: () => void;
}

type Resultado = { tipo: "mina"; mina: Mina } | { tipo: "vista"; vista: Vista; titulo: string; descripcion: string };

/** Barra superior: dónde estoy, buscador global y estado del modelo y del agente. */
export default function BarraSuperior(p: Props) {
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const caja = useRef<HTMLInputElement>(null);
  const entrada = MENU.find((m) => m.vista === p.vista)!;

  useEffect(() => {
    const atajo = (e: KeyboardEvent) => {
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && document.activeElement?.tagName !== "INPUT")) {
        e.preventDefault();
        caja.current?.focus();
      }
    };
    window.addEventListener("keydown", atajo);
    return () => window.removeEventListener("keydown", atajo);
  }, []);

  const resultados = useMemo<Resultado[]>(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    const vistas: Resultado[] = MENU.filter((m) => m.titulo.toLowerCase().includes(t) || m.descripcion.toLowerCase().includes(t)).map((m) => ({
      tipo: "vista",
      vista: m.vista,
      titulo: m.titulo,
      descripcion: m.descripcion,
    }));
    const minas: Resultado[] = p.minas
      .filter((m) => m.mine_id.includes(t) || m.nombre_mina.toLowerCase().includes(t) || m.estado_eeuu.toLowerCase() === t)
      .slice(0, 7)
      .map((mina) => ({ tipo: "mina", mina }));
    return [...vistas.slice(0, 3), ...minas];
  }, [q, p.minas]);

  const elegir = (r: Resultado) => {
    if (r.tipo === "mina") p.onMina(r.mina.mine_id);
    else p.onIr(r.vista);
    setQ("");
    setAbierto(false);
    caja.current?.blur();
  };

  return (
    <header className="vidrio sticky top-3 z-30 flex items-center gap-3 !rounded-[24px] px-3 py-2.5 sm:px-4">
      <button onClick={p.onAbrirMenu} className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-white/10 lg:hidden" aria-label="Abrir menú">
        <Icono nombre="menu" />
      </button>

      <div className="hidden min-w-0 shrink-0 md:block md:w-[210px] xl:w-[260px]">
        <p className="truncate text-[17px] font-semibold leading-tight">{entrada.titulo}</p>
        <p className="truncate text-xs text-white/45">
          Datos hasta {p.periodoActual} · predicción {p.periodoPredicho}
        </p>
      </div>

      <div className="relative min-w-0 flex-1">
        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/25 px-4 py-2 focus-within:border-[#0a84ff]/70">
          <Icono nombre="buscar" className="h-4 w-4 shrink-0 text-white/45" />
          <input
            ref={caja}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setAbierto(true);
              setActivo(0);
            }}
            onFocus={() => setAbierto(true)}
            onBlur={() => setTimeout(() => setAbierto(false), 150)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") setActivo((a) => Math.min(a + 1, resultados.length - 1));
              else if (e.key === "ArrowUp") setActivo((a) => Math.max(a - 1, 0));
              else if (e.key === "Enter" && resultados[activo]) elegir(resultados[activo]);
              else if (e.key === "Escape") caja.current?.blur();
            }}
            placeholder="Buscar mina, Mine ID, estado (WV) o sección…"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-white/35"
          />
          <kbd className="hidden rounded-md border border-white/15 px-1.5 text-[10px] text-white/40 sm:block">Ctrl K</kbd>
        </div>
        <AnimatePresence>
          {abierto && resultados.length > 0 && (
            <motion.ul
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="vidrio absolute inset-x-0 top-12 z-50 overflow-hidden !rounded-2xl !bg-[#0d1222]/95 p-1.5"
            >
              {resultados.map((r, i) => (
                <li key={r.tipo === "mina" ? r.mina.mine_id : r.vista}>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => elegir(r)}
                    onMouseEnter={() => setActivo(i)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm ${i === activo ? "bg-white/10" : ""}`}
                  >
                    {r.tipo === "mina" ? (
                      <>
                        <Icono nombre="unidad" className="h-4 w-4 shrink-0 text-white/45" />
                        <span className="min-w-0 flex-1 truncate">
                          {r.mina.nombre_mina} <span className="text-white/40">· {r.mina.mine_id} · {r.mina.estado_eeuu}</span>
                        </span>
                        <span className="tabular font-semibold" style={{ color: colorRiesgo(r.mina.prob, p.umbral) }}>
                          {pct(r.mina.prob)}
                        </span>
                      </>
                    ) : (
                      <>
                        <Icono nombre="flecha" className="h-4 w-4 shrink-0 text-[#0a84ff]" />
                        <span className="min-w-0 flex-1 truncate">
                          {r.titulo} <span className="text-white/40">· {r.descripcion}</span>
                        </span>
                      </>
                    )}
                  </button>
                </li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
      </div>

      <div className="hidden shrink-0 items-center gap-2 text-xs xl:flex">
        <button onClick={() => p.onIr("modelo")} className="vidrio-suave px-3 py-1.5 hover:bg-white/10" title="Ver modelo y umbral">
          {p.modelo} · umbral <b>{pct(p.umbral, 2)}</b>
        </button>
        <span className="vidrio-suave flex items-center gap-2 px-3 py-1.5" title="Estado de la conexión con el LLM">
          <span className={`h-2 w-2 rounded-full ${p.llm === "sin_conexion" ? "bg-[#ff453a]" : p.llm === "en_linea" ? "bg-[#30d158]" : "bg-white/40"}`} />
          LLM {p.llm === "sin_conexion" ? "sin conexión" : p.llm === "en_linea" ? "en línea" : "en espera"}
        </span>
      </div>

      <button
        onClick={p.onAlternarAgente}
        className={`relative flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm font-medium transition ${
          p.agenteVisible ? "bg-white text-black" : "bg-white/10 hover:bg-white/15"
        }`}
        title={p.agenteVisible ? "Ocultar el agente" : "Mostrar el agente"}
      >
        <LogoAgente tamano={30} />
        <span className="hidden sm:inline">Agente</span>
        {p.ocupado && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 animate-pulse rounded-full bg-[#0a84ff] ring-2 ring-[#0b1020]" />}
      </button>
    </header>
  );
}
