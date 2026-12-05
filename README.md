# Agente de IA para priorización de inspecciones de seguridad minera

Reto final de **Big Data Analytics Avanzado** (Tecsup). Un agente que ayuda al jefe de seguridad de un
corporativo minero a decidir **a qué unidades enviar inspecciones** el próximo trimestre:

1. **Consulta** el historial de accidentabilidad con SQL real (DuckDB-WASM sobre Parquet).
2. **Predice** qué unidades tendrán un accidente con días perdidos el próximo trimestre (modelo ONNX en el navegador).
3. **Propone** un plan de inspección priorizado que el supervisor **aprueba o rechaza**; solo entonces se registra en el log de auditoría.

## Arquitectura

```
① Databricks Free Edition (PySpark)
   Accidents + Mines + MinesProdQuarterly (MSHA, delimitados por "|")
   → limpieza y tipado → JOIN por Mine ID → grano mina-trimestre
   → tasa por 200,000 horas-hombre → etiqueta en t+1 → gold.parquet
   → regresión logística vs Random Forest → matriz de costos → umbral → modelo.onnx + metricas.json
        ⬇ artefactos en public/data/
② GitHub → push → ③ Vercel (Next.js)
   • DuckDB-WASM       SQL sobre gold.parquet, en el navegador
   • ONNX Runtime Web  inferencia del modelo, en el navegador
   • /api/llm          única función de servidor: proxy a NVIDIA (oculta la API key)
```

Si el LLM no responde, el ranking, la predicción, la explicación y el simulador siguen funcionando porque corren en
el navegador; solo se pierde la capa conversacional.

## Herramientas del agente

| Herramienta | Implementación | Devuelve |
|---|---|---|
| `consultar_datos` | DuckDB-WASM sobre la tabla `gold` (solo SELECT, solo `gold`) | filas y agregados del historial |
| `predecir` | ONNX Runtime Web | probabilidad, umbral y clasificación |
| `proponer_plan_inspeccion` | ranking del modelo | plan **pendiente de aprobación** |
| `explicar_prediccion` | probabilidad real vs. probabilidad con cada variable en la mediana del sector | variables que empujaron la predicción |
| `simular_escenario` | `predecir` con variables modificadas | probabilidad del escenario hipotético |

Cada herramienta valida los argumentos del LLM: que el `mine_id` exista y esté activo, que los valores sean
físicamente posibles y que el SQL sea de solo lectura sobre `gold`. Si algo es inválido devuelve un error claro.

## Mapeo a la rúbrica

| Criterio | Dónde |
|---|---|
| 1. Procesa los datos a escala | `databricks/01_etl_spark.py`, `docs/datos.md`, `public/data/conteos_etl.json` |
| 2. Agente que funciona | `lib/agent.ts`, `lib/tools.ts`, `components/ApprovalCard.tsx`, `components/AuditLog.tsx`, `pruebas/` |
| 3. Elige el modelo según el negocio | `databricks/02_modelos.py`, `public/data/metricas.json`, panel "Modelos y umbral", `docs/informe.md` §3.4–3.8 |
| 4. Justifica la arquitectura | `docs/arquitectura.md` |

## Ejecutar en local

```bash
npm install
cp .env.local.example .env.local   # y completar NVIDIA_API_KEY
npm run dev
```

## Datos

Fuente: [MSHA Open Government Data](https://arlweb.msha.gov/opengovernmentdata/ogimsha.asp), Departamento de Trabajo
de EE.UU. Detalle de origen, conteos y metodología en `docs/datos.md`.
