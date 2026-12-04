export const pct = (p: number, dec = 1) => `${(p * 100).toFixed(dec)}%`;
export const soles = (n: number) => `S/ ${Math.round(n).toLocaleString("es-PE")}`;
export const num = (n: number, dec = 0) =>
  n.toLocaleString("es-PE", { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** Verde bajo el 60% del umbral, ámbar hasta el umbral, rojo desde el umbral (se recomienda inspeccionar). */
export function colorRiesgo(p: number, umbral: number) {
  if (p >= umbral) return "#ff453a";
  if (p >= umbral * 0.6) return "#ffd60a";
  return "#30d158";
}
