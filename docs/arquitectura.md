# Arquitectura del agente y justificación técnica

> Criterio 4 de la rúbrica: **qué LLM, qué herramientas y qué enfoque**, y por qué, en el contexto de la seguridad minera.

---

## 0. Resumen de decisiones

| Decisión | Elección | Razón principal en el contexto minero |
|---|---|---|
| Quién calcula el riesgo | **Regresión logística** exportada a **ONNX**, elegida frente a un Random Forest por **interpretabilidad** ante un empate técnico (ROC‑AUC 0.8977 vs. 0.8980; costo con 0.16 % de diferencia) | Un número que decide a qué mina se envía un inspector debe ser **reproducible y auditable**, y el supervisor debe poder **justificarlo ante su jefatura**; un LLM no cumple lo primero y un modelo de caja negra dificulta lo segundo. |
| Dónde corre la predicción | **En el navegador** (ONNX Runtime Web) | Funciona con conectividad intermitente; costo de inferencia cero; el servidor no ve la tabla de datos. |
| Cómo se consulta el historial | **SQL real** con DuckDB‑WASM sobre `gold.parquet`, también en el navegador, solo lectura | Las preguntas sobre el historial se responden con una consulta verificable, no con la memoria del LLM. |
| Qué hace el LLM | **Orquesta herramientas y explica** en lenguaje natural; nunca calcula probabilidades ni costos | Limita el riesgo de alucinación a la redacción, no a las cifras. |
| Qué LLM | **Kimi K2 Instruct** (`moonshotai/kimi-k2-instruct`), modelo **de pesos abiertos** orientado a uso de herramientas, servido por la **API de NVIDIA**; configurable con `NVIDIA_MODEL` | Pesos abiertos y una interfaz compatible con OpenAI: el agente puede pasar a un servidor **on‑premise** cambiando una URL, sin reescribir herramientas ni prompts. |
| Enfoque | **Agente con herramientas (function calling) + contexto curado** en el prompt de sistema | El conocimiento útil es numérico, tabular y cambia cada trimestre: se consulta, no se memoriza. |
| Fine‑tuning | **No** | No hay corpus para entrenarlo, congelaría datos que cambian cada trimestre y no reduce el riesgo que importa (cifras inventadas). Ver §6. |
| Umbral de decisión | **0.0775**, elegido **minimizando el costo esperado en soles** en validación, no 0.5 | En minería un falso negativo (accidente no anticipado) cuesta ~24 veces una inspección: conviene inspeccionar desde ~8 % de probabilidad. |
| Control humano | El agente **propone** un plan; el supervisor lo **aprueba o rechaza**; solo entonces se registra en el **log de auditoría** | La responsabilidad legal y el criterio de campo quedan en la persona. |

---

## 1. El contexto minero fija los requisitos

La arquitectura no se eligió por preferencia tecnológica: se derivó de las condiciones propias de una operación minera.

| # | Condición del contexto | Requisito que impone |
|---|---|---|
| **R1** | **Confidencialidad.** Los registros de accidentes contienen datos de salud de trabajadores (datos sensibles según la Ley 29733 de Protección de Datos Personales) e información que la empresa reporta a los fiscalizadores (SUNAFIL, OSINERGMIN) bajo el DS 024‑2016‑EM. Filtrarlos tiene costo legal y reputacional. | Los datos de detalle no deben salir del perímetro de la empresa. Al LLM solo le llegan **indicadores agregados por mina‑trimestre**, nunca nombres, DNI ni narrativas de accidentes. Debe existir una ruta para operar **sin proveedores externos**. |
| **R2** | **Conectividad.** Las unidades mineras están en zonas remotas (altura, enlaces satelitales o radioenlaces con ancho de banda limitado y cortes). | La función crítica —calcular y ordenar el riesgo— debe funcionar **sin el LLM y sin conexión estable**. El LLM es un complemento que puede degradarse sin romper el sistema. |
| **R3** | **Costo.** El área de seguridad no tiene presupuesto de TI para infraestructura de GPU dedicada en la etapa de piloto. | Cero servidores propios en el prototipo; costo marginal por consulta despreciable frente al costo de una inspección (S/ 5,000) o de un accidente (S/ 120,000). |
| **R4** | **Riesgo de error.** Una recomendación equivocada mueve inspectores (costo) o, peor, deja sin inspeccionar una mina que tendrá un accidente (lesionados). | Las cifras deben venir de un modelo validado y reproducible; las entradas del LLM deben validarse; el sistema debe expresar incertidumbre; la decisión final es humana. |
| **R5** | **Auditabilidad.** Ante un accidente, la empresa debe poder explicar por qué se priorizó (o no) una mina. | Cada recomendación debe poder reconstruirse: modelo, entradas, herramientas llamadas, probabilidad, umbral, decisión del supervisor. |
| **R6** | **Usuarios no técnicos.** Jefes de seguridad y supervisores, no científicos de datos. | Interfaz en español y en lenguaje natural; explicaciones en términos operativos ("la tasa de lesiones de los últimos 4 trimestres sube la probabilidad en 3 puntos"), no estadísticos. |

Cada decisión de las secciones siguientes se referencia contra estos requisitos.

---

## 2. Vista general

```
 ┌──────────────────────────── FUERA DE LÍNEA (cada trimestre) ────────────────────────────┐
 │                                                                                          │
 │   MSHA Open Data ──► Databricks Free Edition · PySpark (01_etl_spark.py) ──► gold.parquet│
 │   Accidents / MinesProdQuarterly / Mines      limpieza, horas‑hombre, tasas,             │
 │                                               ventanas 4t/12t, etiqueta t+1              │
 │                                                        │                                 │
 │                                                        ▼                                 │
 │                              Databricks · scikit‑learn (02_modelos.py)                   │
 │                              RL vs RF · class_weight + corrección al prior ·             │
 │                              split temporal · matriz de costos · umbral                  │
 │                                                        │                                 │
 │                     modelo.onnx  +  metricas.json  +  gold.parquet  (public/data)        │
 └────────────────────────────────────────────────────────┼─────────────────────────────────┘
                                                          ▼  GitHub → Vercel (archivos estáticos)
 ┌───────────────────────────── EN LÍNEA (navegador del usuario) ──────────────────────────┐
 │                                                                                          │
 │   Tablero Next.js                                                                        │
 │     ├─ DuckDB‑WASM ─────── SQL de solo lectura sobre la tabla gold                       │
 │     ├─ ONNX Runtime Web ── modelo.onnx + corrección al prior (predicción determinista)   │
 │     ├─ 5 herramientas (lib/tools.ts) con validación de argumentos                        │
 │     │    consultar_datos · predecir · explicar_prediccion · simular_escenario ·          │
 │     │    proponer_plan_inspeccion                                                        │
 │     ├─ Bucle del agente (lib/agent.ts) ── máx. 8 iteraciones; se DETIENE al proponer plan│
 │     ├─ Tarjeta de aprobación ── el supervisor aprueba / rechaza con comentario           │
 │     └─ Log de auditoría + trazas JSON descargables                                       │
 │                                │                                                         │
 └────────────────────────────────┼─────────────────────────────────────────────────────────┘
                                  ▼  conversación + resultados de herramientas (indicadores agregados)
                     /api/llm  (única función de servidor: inyecta la API key, no guarda datos)
                                  │
                                  ▼
                     Kimi K2 Instruct · API de NVIDIA (integrate.api.nvidia.com)
                     — en producción: modelo abierto servido on‑premise —
```

**Flujo de una consulta** ("tengo 10 inspecciones este trimestre, ¿a qué minas voy?"):

1. El supervisor escribe en español.
2. El navegador envía el prompt de sistema, la conversación y los esquemas de las 5 herramientas a `/api/llm`, que añade la API key y reenvía al LLM.
3. El LLM responde con una **llamada a herramienta**: `proponer_plan_inspeccion({ "cantidad": 10 })`.
4. La herramienta se ejecuta **en el navegador**: valida los argumentos, toma las minas activas ordenadas por probabilidad (calculada con ONNX) y arma un plan con costo de inspecciones, costo evitado esperado y beneficio neto, en estado **`PENDIENTE_APROBACION`**.
5. El bucle **se detiene**: el agente no puede seguir actuando después de proponer un plan. En pantalla aparece la tarjeta de aprobación.
6. El supervisor **aprueba o rechaza** con un comentario; solo entonces la decisión entra al log de auditoría y el agente recibe la decisión para confirmarla. Cada turno deja además una traza JSON con cada llamada al LLM, cada herramienta, sus argumentos, las validaciones aplicadas y los tiempos.

---

## 3. Principio central: el modelo decide el número, el LLM lo explica

La decisión de arquitectura más importante es **separar la predicción de la conversación**.

| Tarea | Responsable | Por qué |
|---|---|---|
| Probabilidad de accidente con días perdidos en t+1 | Modelo ONNX (entrenado en `02_modelos.py`) | Determinista: la misma entrada da siempre la misma salida. Validado en un periodo de prueba que el modelo nunca vio (≥ 2024). Diferencia ONNX vs. scikit‑learn verificada < 1e‑4. |
| Calibración de la probabilidad | Corrección al prior real, igual en Python y en el navegador | El modelo se entrenó con `class_weight="balanced"` (~3 % de positivos), lo que infla las probabilidades; la corrección `p = p_w·π / (p_w·π + (1−p_w)(1−π))` las devuelve a una escala interpretable sin cambiar el ranking. |
| Umbral de "inspeccionar / no inspeccionar" | Matriz de costos (en `metricas.json`) | Es una decisión de negocio cuantificada, no una opinión del LLM. |
| Respuestas sobre el historial | SQL en DuckDB‑WASM | Cifras exactas y reproducibles; la consulta queda en la traza. |
| Ranking, costo del plan, escenarios, explicación | Código TypeScript de las herramientas | Aritmética exacta y testeable. |
| Entender la pregunta, elegir herramientas, escribir el SQL | LLM | Es lo que los LLM hacen bien: lenguaje → intención → acción. |
| Redactar la explicación en español operativo | LLM | Traduce efectos y tasas a lenguaje de un jefe de seguridad (R6). |

Consecuencia: **si el LLM falla, falla la redacción o la elección de herramienta, no la cifra**. Un LLM que "predice" leyendo datos tabulares produce números plausibles pero no calibrados, distintos en cada ejecución e imposibles de auditar (R4, R5). Por eso el LLM no tiene ningún mecanismo para producir una probabilidad que no venga de una herramienta.

### 3.1 Por qué el modelo predictivo es una regresión logística

Se compararon una regresión logística y un Random Forest con split temporal (detalle en `docs/informe.md`, §3). El resultado fue un **empate técnico**:

| Métrica (periodo de prueba 2024 – 2026‑T2) | Regresión logística | Random Forest |
|---|---|---|
| ROC‑AUC | 0.8977 | 0.8980 |
| PR‑AUC | **0.4037** | 0.3999 |
| Costo total con umbral óptimo | S/ 292.30 M | S/ 291.83 M (0.16 % menos, dentro del ruido) |
| Mejor modelo en las 9 combinaciones de costos | se alterna | se alterna |

**Con rendimiento equivalente, el desempate es de negocio: interpretabilidad (R5, R6).** El supervisor tiene que poder justificar ante su jefatura por qué envía una inspección a una unidad específica. Con la regresión logística, la predicción se descompone **de forma exacta y aditiva**: la diferencia en log‑odds entre una mina y una mina mediana del sector es la suma de *coeficiente × (valor − mediana)* de cada variable, ambas estandarizadas. La aplicación recibe los coeficientes, medias y escalas en `metricas.json` (`parametros_logistica`) y `explicar_prediccion` entrega esa descomposición. Un Random Forest de 100 árboles solo permitiría aproximaciones (importancias globales, SHAP), y un 0.16 % de costo no compensa perder la justificación de cada inspección.

El resultado de negocio del modelo elegido, con umbral 0.0775, en el periodo de prueba: **~S/ 24.5 millones menos que la práctica actual (−7.7 %) y el doble de accidentes anticipados (61.4 % frente a 31.4 %)**. La ventaja se mantiene en las 9 combinaciones de supuestos de costo.

---

## 4. Elección del LLM

### 4.1 Criterios

Derivados de §1, en orden de peso:

1. **Function calling confiable**: que elija bien entre 5 herramientas, genere JSON válido y escriba SQL correcto (R4).
2. **Pesos abiertos** y **API estándar**: que exista una ruta para ejecutarlo dentro de la red de la empresa (R1, R2) y no quedar atado a un proveedor.
3. **Calidad en español** técnico‑operativo (R6).
4. **Costo** del piloto (R3).
5. **Latencia** aceptable para una conversación con varias llamadas a herramientas.

### 4.2 Alternativas evaluadas

| Alternativa | Pesos abiertos / on‑premise | Tool calling | Español | Costo piloto | Veredicto |
|---|---|---|---|---|---|
| **Kimi K2 Instruct vía API de NVIDIA** | **Sí**: pesos publicados con licencia abierta; se puede servir con vLLM/SGLang o NIM | Muy bueno: el modelo fue entrenado específicamente para tareas agénticas y uso de herramientas | Bueno | Créditos gratuitos de desarrollo | **Elegido** |
| Modelo abierto mediano (~70B, p. ej. familia Llama) vía la misma API | Sí, y con menos hardware | Bueno, algo menos robusto en cadenas largas de herramientas y SQL | Bueno | Créditos gratuitos | **Alternativa on‑premise**: se cambia con `NVIDIA_MODEL` sin tocar el código. |
| API propietaria de frontera (GPT, Claude, Gemini) | No: los datos siempre salen a un tercero | Excelente | Excelente | Pago por token | Mejor calidad bruta, pero **sin ruta on‑premise** y con dependencia de un único proveedor. Sería la elección si la confidencialidad no fuera restricción. |
| Modelo pequeño local (7–8B en la laptop) | Sí, incluso sin servidor | Irregular: más errores de esquema, de selección de herramienta y de SQL | Aceptable | Cero | Atractivo para conectividad nula, pero aumenta R4. Queda como contingencia extrema. |
| Sin LLM (solo tablero) | — | — | — | Cero | Cumple R1–R4 (el tablero ya existe y funciona solo), pero falla R6: el usuario debe saber qué filtro mover, escribir SQL o leer un efecto. El LLM aporta la consulta libre y la explicación. |

### 4.3 Elección y configuración

**Kimi K2 Instruct** (`moonshotai/kimi-k2-instruct`), de Moonshot AI: modelo de **pesos abiertos** tipo *mixture of experts* (≈1 billón de parámetros en total, ≈32 mil millones activos por token), entrenado con énfasis en **uso de herramientas y tareas agénticas**. Se accede por el endpoint compatible con OpenAI de NVIDIA (`integrate.api.nvidia.com/v1/chat/completions`).

| Parámetro (`app/api/llm/route.ts`, `lib/agent.ts`) | Valor | Motivo |
|---|---|---|
| `temperature` | 0.2 | Consistencia, no creatividad. |
| `max_tokens` | 1,500 | Respuestas breves y operativas. |
| `tool_choice` | `auto` | El modelo decide si necesita una herramienta. |
| Tiempo máximo por llamada | 55 s | Enlaces lentos sin colgar la interfaz. |
| Iteraciones por turno | máx. 8 | Evita bucles de herramientas. |
| Historial enviado | últimos 30 mensajes | Acota tokens y costo. |
| Resultado de herramienta enviado al LLM | máx. 8,000 caracteres | Acota tokens y la cantidad de datos que sale del navegador. |
| Modelo | variable `NVIDIA_MODEL` | Cambiar de modelo sin tocar el código. |

**Por qué Kimi K2 y no un modelo más pequeño.** En este agente, el error más probable del LLM no es de redacción, sino **elegir mal la herramienta o escribir mal el SQL**. Un modelo entrenado para uso de herramientas reduce ese error (R4). Como es *mixture of experts*, solo activa una fracción de sus parámetros por token, lo que mantiene la latencia razonable para su tamaño.

**La ruta on‑premise, con honestidad.** Que los pesos sean abiertos permite ejecutar el modelo dentro de la red de la empresa; pero Kimi K2 completo requiere un servidor con varias GPU de centro de datos. Para una unidad minera, la ruta realista es servir **un modelo abierto mediano** en el servidor de la empresa (NIM o vLLM) y apuntar `NVIDIA_MODEL` y la URL a él. La aplicación no cambia: mismo formato de mensajes, mismas herramientas, mismo prompt. Con una API propietaria esa migración no existe.

---

## 5. Herramientas del agente

Las herramientas son la **única vía** por la que el LLM accede a datos. Todas corren en el navegador (`lib/tools.ts`), son deterministas, **validan los argumentos que envía el LLM** y devuelven JSON con la lista de validaciones aplicadas.

| Herramienta | Implementación | Devuelve | Validaciones |
|---|---|---|---|
| `consultar_datos` | SQL en DuckDB‑WASM sobre la tabla `gold` | hasta 200 filas (50 se envían al LLM) | Solo `SELECT`/`WITH`; una sola sentencia; máx. 3,000 caracteres; lista de palabras prohibidas (`INSERT`, `DROP`, `ATTACH`, `COPY`, `INSTALL`, `SET`…); prohíbe funciones de lectura de archivos (`read_*`, `*_scan`, `glob`); solo la tabla `gold` o CTE propias. |
| `predecir` | ONNX Runtime Web | probabilidad, umbral, clasificación, posición en el ranking, probabilidad del trimestre anterior, variables | `mine_id` de hasta 7 dígitos, existente y **activa** en el último trimestre; si solo existe en el histórico, se informa su último trimestre con actividad y **no se predice**. |
| `explicar_prediccion` | Coeficientes de la regresión logística + ONNX | por variable: valor, mediana del sector, coeficiente, **contribución exacta en log‑odds** y efecto en puntos porcentuales (probabilidad real − probabilidad con esa variable en la mediana) | Igual que `predecir`. |
| `simular_escenario` | `predecir` con variables modificadas | probabilidad actual vs. escenario, cambio de clasificación, cambios aplicados | Solo variables del modelo; no negativas; binarias en 0/1; tope de 3 veces el máximo observado; `accidentes_dp_4t` entero; ajuste proporcional de horas si cambian los empleados; rechaza escenarios físicamente imposibles (más de 24 h × 92 días por trabajador, horas sin trabajadores). |
| `proponer_plan_inspeccion` | ranking del modelo + matriz de costos | plan con costo de inspecciones, costo evitado esperado y beneficio neto, en estado **`PENDIENTE_APROBACION`** | `cantidad` entera de 1 a 50; estado de EE. UU. de 2 letras con minas activas; `mine_ids` explícitos verificados uno a uno. |

**Por qué corren en el navegador.** El modelo ONNX y la tabla oro caben en el cliente. Ejecutar las herramientas localmente significa que la función de servidor **solo reenvía texto** (R1) y que el **tablero funciona con las mismas funciones aunque el LLM no responda** (R2): ranking, predicción, explicación y simulador no dependen del agente.

**Por qué el plan no se ejecuta solo.** `proponer_plan_inspeccion` es la única herramienta con efecto de negocio. Por diseño, el bucle del agente **se detiene** al proponer un plan y el prompt le prohíbe decir que se ejecutó o registró. El paso de "propuesta" a "decisión" requiere un clic del supervisor (R4, R5).

**El conocimiento del dominio va en el prompt de sistema.** El esquema de la tabla `gold`, la fórmula de la tasa por 200,000 horas‑hombre, el periodo actual, el modelo elegido, el umbral y los costos se inyectan en el prompt en cada llamada, generados desde `metricas.json`. Por eso no hace falta una herramienta de glosario ni una base vectorial (§6.3).

---

## 6. Enfoque: agente con herramientas, no fine‑tuning ni RAG vectorial

### 6.1 Por qué un agente con herramientas

La pregunta del usuario rara vez se resuelve con un solo dato. "¿Por qué la mina X está arriba, y qué pasaría si bajara su tasa?" exige predecir, explicar y simular. "¿Qué estado tuvo la peor tasa en 2023?" exige escribir una consulta. Un agente que elige y encadena herramientas resuelve eso sin programar cada combinación en la interfaz, y cada paso queda en la traza.

### 6.2 Por qué no fine‑tuning

| Argumento | Detalle |
|---|---|
| **No hay datos para hacerlo** | El fine‑tuning de un LLM requiere miles de pares pregunta → respuesta ideal en el dominio. No existen; habría que fabricarlos, y entrenar con datos sintéticos enseña el estilo del que los escribió, no el dominio. |
| **El conocimiento cambia cada trimestre** | Las tasas, el ranking y el modelo se actualizan con cada carga de MSHA. Un modelo ajustado "memorizaría" el trimestre del entrenamiento y respondería con datos vencidos. Las herramientas siempre leen el dato vigente. |
| **No resuelve el riesgo que importa** | El riesgo crítico es que el LLM **invente una cifra**. El fine‑tuning no elimina la alucinación; puede hacerla más convincente. Lo que la elimina es que la cifra venga de una herramienta. |
| **La predicción ya está resuelta** | El problema predictivo es tabular y lo resuelve mejor, más barato y de forma auditable un modelo clásico. Usar el LLM como predictor sería usar la herramienta equivocada. |
| **El tool calling ya viene entrenado** | Kimi K2 fue entrenado para uso de herramientas; lo que falta es contexto del dominio, y eso lo da el prompt de sistema. |
| **Confidencialidad** | Ajustar un modelo con registros de accidentes incrusta datos sensibles en los pesos, que luego no se pueden borrar ni auditar (R1). |
| **Costo y mantenimiento** | GPU para entrenar un modelo de este tamaño, evaluación de cada versión, re‑entrenamiento periódico. Sin beneficio medible frente al prompt. |
| **Rompe la portabilidad** | Un modelo ajustado es un artefacto propio que hay que alojar; el modelo base se reemplaza por una versión mejor cambiando una variable de entorno. |

**Cuándo sí se justificaría:** si en producción se acumulara un registro de consultas reales con respuestas corregidas por especialistas —las trazas JSON ya lo permiten— y se detectara un error sistemático que el prompt no corrige. Aun así, se probaría primero con ejemplos en el prompt (*few‑shot*).

### 6.3 Por qué no RAG con base vectorial

El conocimiento textual del sistema (esquema de la tabla, definiciones, fórmula de la tasa, supuestos de costo, reglas) ocupa menos de una página y **va completo en el prompt de sistema**. Una base vectorial añadiría infraestructura, latencia y un punto de fallo (recuperar el fragmento equivocado) sin beneficio. Para datos estructurados, la "recuperación" correcta es **SQL**, y eso ya lo hace `consultar_datos`. Se reconsideraría un RAG si se incorporaran documentos extensos: reglamentos, PETS, informes de investigación de accidentes.

---

## 7. Control del riesgo de error (guardrails)

En capas, de los datos a la decisión:

| Capa | Control | Requisito |
|---|---|---|
| Datos | ETL con conteos registrados en cada paso (`conteos_etl.json`); exclusión del trimestre incompleto; activas = horas > 0 (evita sesgo de supervivencia). | R4, R5 |
| Modelo | Split temporal (entrena ≤ 2021, umbral en 2022–2023, reporta en ≥ 2024); `class_weight="balanced"` con corrección al prior; comparación contra la práctica actual; sensibilidad de los costos supuestos; modelo interpretable para que cada recomendación pueda justificarse. | R4, R5 |
| Exportación | ONNX verificado contra scikit‑learn (diferencia máxima < 1e‑4); casos de verificación que se recalculan en el navegador. | R4, R5 |
| Argumentos del LLM | Validación en cada herramienta (§5): minas existentes y activas, rangos físicamente posibles, cantidades acotadas. Un argumento inválido devuelve un **error claro** que el LLM debe explicar, no un resultado inventado. | R4 |
| SQL del LLM | Validador de solo lectura (§5) **y**, como defensa en profundidad, DuckDB configurado con `enable_external_access = false` y `lock_configuration = true`: aunque una consulta pasara el validador, no podría leer archivos ni URL ni cambiar la configuración. | R1, R4 |
| Prompt de sistema | 6 reglas: (1) toda cifra sale de una herramienta; (2) tasas agregadas como `sum(lesiones)/sum(horas)×200,000`, nunca promedio de tasas; (3) qué herramienta usar para cada tipo de pregunta; (4) el plan queda pendiente, nunca decir que se ejecutó; (5) ante un error de validación, explicarlo y no adivinar; (6) español, breve, probabilidades en %. | R4, R6 |
| Bucle | Máximo 8 iteraciones; se detiene al proponer un plan. | R4 |
| Decisión | **Aprobación humana obligatoria** con comentario; el supervisor puede incorporar información que el modelo no tiene (cambios de turno, obras nuevas, reportes de actos subestándar). | R4 |
| Trazabilidad | Log de auditoría (decisión, usuario, fecha, unidades, costo, beneficio, comentario) exportable a JSON; traza JSON por turno con cada paso del LLM, cada herramienta, argumentos, validaciones, resultado, tiempos y modelo usado. | R5 |
| Pruebas | 5 pruebas documentadas en `pruebas/`: uso normal, explicación, escenario, casos límite y manipulación. | R4 |

**Superficie de inyección de instrucciones.** Es baja: el agente no navega la web ni lee documentos externos. El único texto libre de terceros que entra al contexto son los nombres de minas y commodities de MSHA, tratados como datos. Las herramientas no tienen efectos irreversibles: lo único con efecto de negocio (el plan) requiere aprobación humana.

---

## 8. Confidencialidad: qué dato va a dónde

| Dato | Dónde vive | ¿Llega al LLM? |
|---|---|---|
| Registros de accidentes individuales (incluidas narrativa y grado de lesión) | Databricks (volumen del workspace) | **No.** El ETL los agrega a conteos por mina‑trimestre; la narrativa no se usa. |
| Tabla oro (mina‑trimestre, indicadores agregados) | `public/data/gold.parquet`, cargada en DuckDB‑WASM en el navegador | Solo las filas que devuelve una herramienta (máx. 50 filas / 8,000 caracteres por resultado). |
| Modelo y métricas | `public/data/` | El umbral, los costos y el modelo elegido van en el prompt de sistema; medianas y coeficientes, a través de `explicar_prediccion`. |
| Conversación | Navegador → `/api/llm` → API de NVIDIA | Sí (últimos 30 mensajes). La función de servidor no la almacena. |
| API key | Variable de entorno del servidor (`NVIDIA_API_KEY`) | No; nunca llega al navegador. |
| Log de auditoría y trazas | `localStorage` del navegador; exportables a JSON | No. |

**En el prototipo** los datos son públicos (MSHA, EE. UU.), por lo que servir la tabla oro como archivo estático y enviar indicadores agregados a una API externa no expone información confidencial.

**En producción con datos propios de la empresa** cambian tres cosas: (1) la tabla oro se sirve detrás de autenticación, no como archivo público; (2) al LLM solo llegan indicadores agregados por unidad, sin datos personales —coherente con el principio de minimización de la Ley 29733—; y (3) si la política de la empresa no admite que ni siquiera esos agregados salgan, el LLM se sirve **on‑premise** (§4.3). Ningún dato sale del perímetro y la aplicación no cambia.

---

## 9. Conectividad: degradación controlada

El tablero muestra en todo momento un indicador del estado del LLM ("en línea" / "sin conexión").

| Situación | Qué funciona | Qué no |
|---|---|---|
| Conexión normal | Todo | — |
| El LLM no responde (corte, latencia satelital, cuota agotada) | Ranking, predicción, explicación por variables, simulador de escenarios, panel de modelos y log de auditoría: todo corre en el navegador con las mismas funciones de las herramientas | Conversación en lenguaje natural y planes propuestos por el agente. El indicador pasa a "sin conexión". |
| Sin internet, con la aplicación ya cargada | Igual que el caso anterior: el modelo, la tabla y DuckDB ya están en memoria | Conversación; recargar la página (la aplicación no tiene caché offline). |
| Producción en sitio remoto | LLM on‑premise en el servidor de la unidad; la aplicación y los datos servidos desde la red interna | — |

La función crítica para la seguridad —saber qué minas tienen mayor riesgo y por qué— **no depende del LLM**.

Todos los binarios del navegador (DuckDB‑WASM, su extensión Parquet y ONNX Runtime Web) se sirven desde el mismo dominio de la aplicación: no hay dependencias de CDN externas al cargar la página, lo que también facilita servirla desde la red interna de una unidad.

---

## 10. Costo

| Componente | Prototipo | Producción (estimado) |
|---|---|---|
| ETL y entrenamiento | Databricks Free Edition (cómputo serverless) | Un job trimestral; minutos de cómputo |
| Inferencia del modelo y SQL | **Cero**: ONNX Runtime Web y DuckDB‑WASM corren en el navegador del usuario | Cero |
| Hosting | Vercel (plan gratuito): archivos estáticos + una función de servidor | Servidor interno existente |
| LLM | Créditos gratuitos de desarrollo de la API de NVIDIA | Por token en la nube, o costo fijo de un servidor con GPU on‑premise |

**Orden de magnitud del LLM.** En cada iteración se envían el prompt de sistema, los esquemas de las 5 herramientas y el historial; una consulta típica con 2–3 llamadas a herramientas consume del orden de miles de tokens. Un equipo de seguridad que hace unas cientos de consultas por trimestre consume del orden de un millón de tokens: con precios de mercado de modelos abiertos, **unos pocos dólares por trimestre** `[PENDIENTE: ajustar con el consumo medido en las pruebas —la función /api/llm ya devuelve "usage"— y el precio vigente por millón de tokens]`.

**Comparación con el negocio.** Una inspección innecesaria cuesta S/ 5,000 y un accidente con días perdidos S/ 120,000 (supuestos de `02_modelos.py`). El costo del LLM es varios órdenes de magnitud menor que el ahorro de mover **una** inspección a la mina correcta. El costo no es la restricción que limita la arquitectura; la confidencialidad y el riesgo de error sí lo son.

---

## 11. Limitaciones y riesgos

### 11.1 Del modelo y los datos

| Limitación / riesgo | Impacto | Mitigación |
|---|---|---|
| **Datos de EE. UU., no del Perú.** MSHA es la fuente pública más completa a nivel mina‑trimestre; no hay equivalente abierto peruano con horas‑hombre por unidad. | Los coeficientes no se trasladan directamente a minas peruanas (otra regulación, otra cultura de reporte, otra mezcla de minerales). | El **método** (ETL, variables, matriz de costos, umbral) sí se traslada. En producción se reentrena con los datos propios de la empresa (los registros que ya exige el DS 024‑2016‑EM). |
| **Solo accidentes del operador; contratistas excluidos.** Necesario para que numerador y denominador sean la misma población. | En la minería peruana los contratistas concentran una parte muy relevante de los accidentes; el modelo no los cubre. | Declarado explícitamente. Con datos propios, incorporar horas‑hombre de contratistas y modelarlos. |
| **Subregistro de accidentes.** El modelo aprende de lo reportado. | Minas que reportan poco pueden aparecer como de bajo riesgo. | El agente nunca califica una mina como "segura"; el criterio del inspector complementa. |
| **Costos supuestos, no medidos.** S/ 5,000 por inspección, S/ 120,000 por accidente, 50 % de eficacia. | **El umbral óptimo se mueve entre 0.0275 y 0.38** según los supuestos (≈ 1 / (razón × eficacia)): cuántas minas conviene inspeccionar depende de costos que hoy son estimados. | Sensibilidad con 9 combinaciones (razones 10:1, 24:1, 50:1 × eficacia 30/50/70 %): en **todas** el modelo cuesta menos que la práctica actual y que inspeccionar todas, así que la conclusión no depende de los supuestos; el umbral sí, y debe recalibrarse con costos reales antes de producción. |
| **Evento poco frecuente** (3.03 % de mina‑trimestres con accidente con días perdidos). | Precisión de 20 %: 4 de cada 5 inspecciones van a minas que no tendrán accidente. | Es lo correcto con un accidente 24 veces más caro que una inspección: conviene inspeccionar desde ~8 % de probabilidad. Se evalúa con costo, recall y PR‑AUC, no con exactitud; `class_weight` + corrección al prior. |
| **Minas pequeñas.** Con pocas horas‑hombre, una lesión dispara la tasa. | Tasas ruidosas, rankings inestables. | Ventanas de 4 y 12 trimestres; horas trabajadas como variable del modelo. |
| **Deriva temporal.** Cambios regulatorios, de tecnología o de mezcla de minas. | El desempeño se degrada con el tiempo. | Reentrenamiento trimestral; el split temporal ya mide desempeño "a futuro". |
| **Correlación, no causalidad.** | `simular_escenario` muestra cómo cambia la predicción, no el efecto real de una intervención. | Declarado al usuario; el prompt pide hablar de probabilidad, no de garantías. |
| **Lectura de las contribuciones.** La descomposición en log‑odds es exacta, pero el efecto en puntos porcentuales se calcula cambiando una variable a la vez. | Los efectos en puntos porcentuales no suman exactamente la diferencia total de probabilidad (la función logística no es lineal). | La herramienta entrega ambas cifras y declara el método; el supervisor usa la contribución en log‑odds para el orden de importancia y los puntos porcentuales como magnitud intuitiva. |
| **Modelo lineal.** La regresión logística no captura interacciones entre variables. | Podría perder patrones no lineales. | El Random Forest, que sí los captura, no obtuvo mejor desempeño (empate técnico): la pérdida es despreciable en estos datos. |

### 11.2 Del LLM y del agente

| Limitación / riesgo | Impacto | Mitigación |
|---|---|---|
| **Alucinación** de cifras o de minas. | Decisión basada en un número falso. | Cifras solo de herramientas; validación de `mine_id`; temperatura 0.2; resultados de herramientas visibles en la interfaz; pruebas específicas. |
| **SQL seguro pero semánticamente incorrecto** (p. ej., promediar tasas en vez de recalcularlas). | Respuesta sobre el historial con un número mal calculado. | Regla explícita en el prompt; el SQL queda en la traza para revisión; prueba dedicada. |
| **Selección errónea de herramienta** o argumentos inválidos. | Respuesta incompleta o error. | Esquemas con descripciones precisas; validación en la herramienta; el error vuelve al LLM, que puede corregir en la siguiente iteración. |
| **Sesgo de automatización.** El supervisor aprueba sin revisar. | Se pierde el criterio de campo. | Aprobación explícita con campo de comentario; lenguaje de probabilidad; costo y beneficio del plan visibles. |
| **Log de auditoría solo en el navegador** (`localStorage`). | Se pierde si se borra el navegador; no es inviolable. | Suficiente para el prototipo y exportable a JSON; en producción, almacenamiento en servidor con registros de solo escritura. |
| **Dependencia de un proveedor externo** en el prototipo. | Caída del servicio o cambio de condiciones. | Degradación controlada (§9); modelo abierto y API compatible con OpenAI: se cambia de proveedor o se pasa a on‑premise con variables de entorno. |
| **Hardware para on‑premise.** Kimi K2 completo requiere varias GPU de centro de datos. | La ruta on‑premise con el mismo modelo es cara. | Servir un modelo abierto mediano on‑premise con la misma interfaz (§4.3), validado con las mismas 5 pruebas. |
| **Inyección de instrucciones.** | Que un texto en los datos altere el comportamiento. | Superficie baja (§7); ninguna herramienta tiene efectos irreversibles. |
| **Variabilidad entre ejecuciones.** | La misma pregunta puede redactarse distinto. | Las cifras no varían (ONNX y SQL son deterministas); solo varía la redacción. |

### 11.3 Lo que el sistema no hace

- **No reemplaza** la inspección, el IPERC ni el criterio del jefe de seguridad.
- **No ejecuta** ninguna acción por su cuenta: propone un plan que una persona aprueba.
- **No predice** accidentes individuales, ni a qué trabajador, ni el día: estima la probabilidad de **al menos un** accidente con días perdidos en una mina en el **próximo trimestre**.
- **No usa** información cualitativa (reportes de actos y condiciones subestándar, auditorías, rotación de personal), que en la práctica es muy predictiva. Es la mejora natural con datos internos.

---

## 12. Pendientes

Completar con los artefactos finales y eliminar esta sección antes de entregar:

1. Consumo de tokens medido en las 5 pruebas y precio vigente (§10). `[PENDIENTE]`
