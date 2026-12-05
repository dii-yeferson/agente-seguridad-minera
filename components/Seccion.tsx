"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useState, type ReactNode } from "react";
import { Icono } from "./Iconos";

interface Props {
  id?: string;
  titulo: string;
  /** Una línea corta; el detalle va en `ayuda` (se muestra al pasar el cursor por ⓘ). */
  subtitulo?: string;
  ayuda?: string;
  acciones?: ReactNode;
  abiertoInicial?: boolean;
  className?: string;
  children: ReactNode;
}

/** Tarjeta plegable: todas las secciones del tablero se pueden encoger y desplegar. */
export default function Seccion({ id, titulo, subtitulo, ayuda, acciones, abiertoInicial = true, className = "", children }: Props) {
  const [abierto, setAbierto] = useState(abiertoInicial);
  return (
    <section id={id} className={`vidrio min-w-0 scroll-mt-24 ${className}`}>
      <header className="flex items-center gap-3 px-5 py-3.5">
        <button
          onClick={() => setAbierto((a) => !a)}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          aria-expanded={abierto}
        >
          <motion.span animate={{ rotate: abierto ? 0 : -90 }} className="text-white/45">
            <Icono nombre="abajo" className="h-4 w-4" />
          </motion.span>
          <span className="min-w-0">
            <span className="titulo-panel block truncate">{titulo}</span>
            {subtitulo && <span className="block truncate text-xs text-white/45">{subtitulo}</span>}
          </span>
          {ayuda && (
            <span title={ayuda} className="grid h-5 w-5 shrink-0 cursor-help place-items-center rounded-full bg-white/10 text-[11px] text-white/60">
              i
            </span>
          )}
        </button>
        {acciones && <div className="flex shrink-0 items-center gap-2">{acciones}</div>}
      </header>
      <AnimatePresence initial={false}>
        {abierto && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="px-5 pb-5">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
