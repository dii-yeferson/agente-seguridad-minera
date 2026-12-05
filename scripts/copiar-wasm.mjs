// Copia a public/ los binarios WebAssembly de DuckDB y ONNX Runtime para servirlos desde el mismo dominio.
import { copyFileSync, mkdirSync } from "node:fs";

const copias = {
  "public/duckdb": [
    "node_modules/@duckdb/duckdb-wasm/dist/duckdb-eh.wasm",
    "node_modules/@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js",
  ],
  "public/ort": [
    "node_modules/onnxruntime-web/dist/ort.wasm.min.mjs",
    "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs",
    "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
  ],
};

for (const [destino, archivos] of Object.entries(copias)) {
  mkdirSync(destino, { recursive: true });
  for (const origen of archivos) copyFileSync(origen, `${destino}/${origen.split("/").pop()}`);
}
console.log("WASM copiado a public/duckdb y public/ort");
