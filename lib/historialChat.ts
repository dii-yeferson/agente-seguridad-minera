// Historial de conversaciones con el agente, guardado solo en este navegador (localStorage).
// Cada conversación se borra sola 24 horas después de su último mensaje.
import type { ItemChat } from "@/components/AgentChat";
import type { Mensaje, Traza } from "./agent";

export interface Conversacion {
  id: string;
  titulo: string;
  creada: string;
  actualizada: string;
  items: ItemChat[];
  /** Mensajes en formato del LLM, para poder continuar la conversación. */
  historial: Mensaje[];
  trazas: Traza[];
}

const CLAVE = "historial-chat-v1";
export const DURACION_MS = 24 * 60 * 60 * 1000;
const MAX_RESULTADO = 4000; // caracteres del resultado de una herramienta que se guardan para mostrar en el chip

const vigente = (c: Conversacion, ahora = Date.now()) => ahora - new Date(c.actualizada).getTime() < DURACION_MS;

export function cargarConversaciones(): Conversacion[] {
  if (typeof window === "undefined") return [];
  try {
    const todas = JSON.parse(localStorage.getItem(CLAVE) ?? "[]") as Conversacion[];
    const vivas = todas.filter((c) => vigente(c));
    if (vivas.length !== todas.length) guardarConversaciones(vivas);
    return vivas;
  } catch {
    return [];
  }
}

export function purgarVencidas(lista: Conversacion[]): Conversacion[] {
  const ahora = Date.now();
  return lista.filter((c) => vigente(c, ahora));
}

/** Recorta resultados grandes de herramientas en los ítems visibles (el historial del LLM se guarda completo). */
function aligerar(c: Conversacion): Conversacion {
  return {
    ...c,
    items: c.items.map((x) => {
      if (x.tipo !== "herramienta" || x.resultado === undefined) return x;
      const s = JSON.stringify(x.resultado);
      return s.length > MAX_RESULTADO ? { ...x, resultado: `${s.slice(0, MAX_RESULTADO)}… (recortado)` } : x;
    }),
  };
}

/** Guarda la lista; si no cabe en el almacenamiento del navegador, descarta primero las conversaciones más antiguas. */
export function guardarConversaciones(lista: Conversacion[]) {
  let resto = [...lista].sort((a, b) => b.actualizada.localeCompare(a.actualizada)).map(aligerar);
  while (true) {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(resto));
      return;
    } catch {
      if (resto.length <= 1) {
        localStorage.removeItem(CLAVE);
        return;
      }
      resto = resto.slice(0, -1);
    }
  }
}

/** "hace 5 min", "hace 3 h" */
export function haceCuanto(fecha: string, ahora = Date.now()) {
  const min = Math.max(0, Math.round((ahora - new Date(fecha).getTime()) / 60000));
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  return `hace ${Math.floor(min / 60)} h`;
}

/** Horas que le quedan antes de borrarse. */
export function horasRestantes(c: Conversacion, ahora = Date.now()) {
  // "ahora" puede venir de un reloj que se refresca cada minuto: se acota a 24 h para no mostrar 25.
  const ms = Math.min(DURACION_MS, new Date(c.actualizada).getTime() + DURACION_MS - ahora);
  return Math.max(0, Math.ceil(ms / 3600000));
}
