# Arquitectura del agente y justificación técnica

> Criterio 4 de la rúbrica: **qué LLM, qué herramientas y qué enfoque**, y por qué, en el contexto de la seguridad minera.

---

## 0. Resumen de decisiones

| Decisión | Elección | Razón principal en el contexto minero |
|---|---|---|
| Quién calcula el riesgo | Modelo clásico entrenado (regresión logística / Random Forest), exportado a **ONNX** | Un número que decide a qué mina se envía un inspector debe ser **reproducible y auditable**; un LLM no lo es. |
| Dónde corre la predicción | **En el navegador** (ONNX Runtime Web) | Los datos de la mina no salen del equipo del usuario; funciona con conectividad intermitente; costo de inferencia cero. |
| Qué hace el LLM | **Orquesta herramientas y explica** en lenguaje natural; nunca calcula probabilidades ni costos | Reduce el riesgo de alucinación a la redacción, no a las cifras. |
| Qué LLM | Modelo **de pesos abiertos** con *tool calling*, servido por la **API de NVIDIA** (NIM) | El mismo modelo puede llevarse **on‑premise** (contenedor NIM en el servidor de la mina) sin reescribir nada: resuelve confidencialidad y conectividad en producción. |
| Enfoque | **Agente con herramientas (function calling) + contexto curado** en el prompt | El conocimiento útil es numérico, tabular y cambia cada trimestre: se consulta, no se memoriza. |
| Fine‑tuning | **No** | No hay corpus para entrenarlo, congelaría datos que cambian cada trimestre y no reduce el riesgo que importa (cifras inventadas). Ver §6. |
| Umbral de decisión | Elegido **minimizando el costo esperado en soles** en validación, no 0.5 | En minería un falso negativo (accidente no anticipado) cuesta ~24 veces una inspección. |
| Control humano | El agente **recomienda**, el jefe de seguridad **decide** | Responsabilidad legal y criterio de campo quedan en la persona. |

---

## 1. El contexto minero fija los requisitos

La arquitectura no se eligió por preferencia tecnológica: se derivó de cuatro condiciones propias de una operación minera.

| # | Condición del contexto | Requisito que impone |
|---|---|---|
| **R1** | **Confidencialidad.** Los registros de accidentes contienen datos de salud de trabajadores (datos sensibles según la Ley 29733 de Protección de Datos Personales) e información que la empresa reporta a los fiscalizadores (SUNAFIL, OSINERGMIN) bajo el DS 024‑2016‑EM. Filtrarlos tiene costo legal y reputacional. | Los datos de detalle no deben salir del perímetro de la empresa. Al LLM solo le llegan **indicadores agregados por mina‑trimestre**, nunca nombres, DNI ni narrativas de accidentes. Debe existir una ruta para operar **sin proveedores externos**. |
| **R2** | **Conectividad.** Las unidades mineras están en zonas remotas (altura, enlaces satelitales o radioenlaces con ancho de banda limitado y cortes). | La función crítica —calcular y ordenar el riesgo— debe funcionar **sin internet**. El LLM es un complemento que puede degradarse sin romper el sistema. |
| **R3** | **Costo.** El área de seguridad no tiene presupuesto de TI para infraestructura de GPU dedicada en la etapa de piloto. | Cero servidores propios en el prototipo; costo marginal por consulta despreciable frente al costo de una inspección (S/ 5,000) o de un accidente (S/ 120,000). |
| **R4** | **Riesgo de error.** Una recomendación equivocada mueve inspectores (costo) o, peor, deja sin inspeccionar una mina que tendrá un accidente (lesionados). | Las cifras deben venir de un modelo validado y reproducible; el sistema debe expresar incertidumbre, no fingir certeza; la decisión final es humana. |
| **R5** | **Auditabilidad.** Ante un accidente, la empresa debe poder explicar por qué se priorizó (o no) una mina. | Cada recomendación debe poder reconstruirse: versión del modelo, entradas, probabilidad, umbral y factores. |
| **R6** | **Usuarios no técnicos.** Jefes de seguridad y supervisores, no científicos de datos. | Interfaz en español y en lenguaje natural; explicaciones en términos operativos ("la tasa de lesiones de los últimos 4 trimestres duplica la mediana"), no estadísticos. |

Cada decisión de las secciones siguientes se referencia contra estos requisitos.

---

## 2. Vista general

```
 ┌──────────────────────────── FUERA DE LÍNEA (cada trimestre) ────────────────────────────┐
 │                                                                                          │
 │   MSHA Open Data ──► Databricks · PySpark (01_etl_spark.py) ──► gold.parquet             │
 │   Accidents / MinesProdQuarterly / Mines      limpieza, horas‑hombre, tasas,             │
 │                                               ventanas 4t/12t, etiqueta t+1              │
 │                                                        │                                 │
 │                                                        ▼                                 │
 │                              Databricks · scikit‑learn (02_modelos.py)                   │
 │                              RL vs RF · split temporal · matriz de costos · umbral       │
 │                                                        │                                 │
 │                          modelo.onnx  +  metricas.json  +  datos del trimestre actual    │
 └────────────────────────────────────────────────────────┼─────────────────────────────────┘
                                                          ▼  (archivos estáticos, public/data)
 ┌───────────────────────────── EN LÍNEA (navegador del usuario) ──────────────────────────┐
 │                                                                                          │
 │   Interfaz web (Next.js)                                                                 │
 │     ├─ ONNX Runtime Web ── ejecuta modelo.onnx localmente (predicción determinista)      │
 │     ├─ Herramientas del agente (TypeScript): buscar, predecir, explicar, priorizar,      │
 │     │   simular, definir  ── leen datos locales y el modelo; devuelven JSON              │
 │     └─ Bucle del agente ── envía al LLM la conversación + resultados de herramientas     │
 │                                │                                                         │
 └────────────────────────────────┼─────────────────────────────────────────────────────────┘
                                  ▼  solo texto de la conversación e indicadores agregados
                     Ruta de servidor /api/llm (guarda la API key, no guarda datos)
                                  │
                                  ▼
                     LLM de pesos abiertos · API de NVIDIA (NIM)
                     — en producción: contenedor NIM on‑premise —
```

**Flujo de una consulta** ("¿qué minas debo inspeccionar este trimestre si tengo 10 inspecciones?"):

1. El usuario escribe en español.
2. La interfaz envía la conversación y la lista de herramientas disponibles a `/api/llm`, que la reenvía al LLM.
3. El LLM responde con una **llamada a herramienta**, por ejemplo `priorizar_inspecciones({ "cupo": 10 })`.
4. La herramienta se ejecuta **en el navegador**: corre el modelo ONNX sobre las minas activas del trimestre, ordena por probabilidad, aplica el umbral de costo y devuelve un JSON con mina, probabilidad y factores.
5. El resultado vuelve al LLM, que redacta la respuesta citando **solo** las cifras del JSON.
6. La interfaz muestra la respuesta junto con la tabla de la herramienta, para que el usuario pueda verificar cada número.

---

## 3. Principio central: el modelo decide el número, el LLM lo explica

La decisión de arquitectura más importante es **separar la predicción de la conversación**.

| Tarea | Responsable | Por qué |
|---|---|---|
| Probabilidad de accidente con días perdidos en t+1 | Modelo ONNX (entrenado en `02_modelos.py`) | Determinista: la misma entrada da siempre la misma salida. Validado en un periodo de prueba que el modelo nunca vio (≥ 2024). Diferencia ONNX vs. scikit‑learn verificada < 1e‑4. |
| Umbral de "inspeccionar / no inspeccionar" | Matriz de costos (en `metricas.json`) | Es una decisión de negocio cuantificada, no una opinión del LLM. |
| Ranking, filtros, cálculo de costos, escenarios | Código TypeScript de las herramientas | Aritmética exacta y testeable. |
| Entender la pregunta, elegir herramientas, encadenarlas | LLM | Es lo que los LLM hacen bien: lenguaje → intención → acción. |
| Redactar la explicación en español operativo | LLM | Traduce coeficientes y tasas a lenguaje de un jefe de seguridad (R6). |

Consecuencia: **si el LLM falla, falla la redacción, no la cifra**. Un LLM que "predice" directamente leyendo datos tabulares produce números plausibles pero no calibrados, distintos en cada ejecución e imposibles de auditar (R4, R5). Por eso el LLM no tiene acceso a ningún mecanismo para producir una probabilidad que no venga de una herramienta.

---

## 4. Elección del LLM

### 4.1 Criterios

Derivados de §1, en orden de peso:

1. **Ruta a operación on‑premise** (R1, R2): que el mismo modelo pueda ejecutarse dentro de la red de la mina.
2. **Function calling confiable**: que genere llamadas a herramientas con JSON válido y respete el esquema.
3. **Calidad en español** técnico‑operativo.
4. **Costo** del piloto (R3).
5. **Latencia** aceptable para una conversación (pocos segundos).

### 4.2 Alternativas evaluadas

| Alternativa | On‑premise | Tool calling | Español | Costo piloto | Veredicto |
|---|---|---|---|---|---|
| **LLM de pesos abiertos (Kimi K2 Instruct, MoE) vía API de NVIDIA / NIM** | **Sí**: el mismo modelo se despliega como contenedor NIM en un servidor con GPU de la empresa | Sí, interfaz compatible con OpenAI | Bueno | Créditos gratuitos de desarrollo | **Elegido** |
| API propietaria de frontera (GPT, Claude, Gemini) | No: los datos siempre salen a un tercero | Excelente | Excelente | Pago por token | Mejor calidad bruta, pero **sin ruta on‑premise** y con dependencia de un único proveedor. Sería la elección si la confidencialidad no fuera restricción. |
| Modelo pequeño local (7–8B, p. ej. con Ollama en la laptop) | Sí, incluso sin servidor | Irregular: más errores de esquema y de selección de herramienta | Aceptable | Cero | Atractivo para conectividad nula, pero el tool calling poco confiable aumenta R4. Queda como **plan de contingencia** (§9). |
| Sin LLM (solo dashboard) | Sí | — | — | Cero | Cumple R1–R4, pero falla R6: el usuario debe saber qué filtro mover y cómo leer un coeficiente. El LLM aporta la capa de explicación y consulta libre. |

### 4.3 Elección

**Modelo de pesos abiertos con tool calling, servido por la API de NVIDIA: `moonshotai/kimi-k2-instruct`** (se puede cambiar sin tocar código con la variable `NVIDIA_MODEL`), con estos parámetros:

- `temperature` baja (0–0.2): se busca consistencia, no creatividad.
- Límite de tokens de salida acotado: respuestas breves y operativas.
- Prompt de sistema en español con reglas de dominio y de seguridad (§7).

**El argumento decisivo es la portabilidad**: el prototipo usa el endpoint en la nube de NVIDIA porque no requiere infraestructura (R3); en producción, la misma imagen NIM corre en un servidor de la empresa y la aplicación solo cambia la URL base. No hay que reentrenar, reescribir prompts ni cambiar el formato de las herramientas. Con una API propietaria esa migración no existe.

---

## 5. Herramientas del agente

Las herramientas son la única vía por la que el LLM accede a datos. Todas son funciones deterministas, con entradas validadas y salida JSON.

Implementadas en `lib/tools.ts`; el bucle de tool calling está en `lib/agent.ts`.

| Herramienta | Entrada | Salida | Validación | Qué evita |
|---|---|---|---|---|
| `consultar_datos` | `sql` (DuckDB) | hasta 200 filas del historial (50 se envían al LLM) | Solo `SELECT`/`WITH`, una sentencia, solo la tabla `gold`; sin funciones de lectura de archivos. Además DuckDB queda con `enable_external_access = false`. | Que el LLM invente cifras históricas o lea otra cosa que la tabla oro. |
| `predecir` | `mine_id` | probabilidad, umbral, clasificación, posición en el ranking, valores de las 10 variables | El `mine_id` existe y reportó horas en el trimestre actual; si existe pero está inactiva, se dice desde cuándo. | Que el LLM estime riesgo "a ojo". |
| `explicar_prediccion` | `mine_id` | para cada variable: valor, mediana del sector y efecto en puntos porcentuales (probabilidad real − probabilidad con esa variable en la mediana) | Igual que `predecir`. | Explicaciones inventadas: el efecto se calcula con el mismo modelo ONNX. |
| `simular_escenario` | `mine_id` + `cambios` (nuevos valores absolutos) | probabilidad actual y del escenario, diferencia en pp | Variables permitidas, valores no negativos, binarias 0/1, tope de 3× el máximo observado, y coherencia física: no más de 24 h × 92 días por trabajador en un trimestre. Si cambian los trabajadores, las horas se ajustan en proporción. | Escenarios imposibles presentados como válidos. |
| `proponer_plan_inspeccion` | `cantidad` (1–50), filtro opcional por estado o lista de `mine_id` | plan priorizado con costo de inspecciones, costo evitado esperado y beneficio neto, en estado **PENDIENTE_APROBACION** | Rango de `cantidad`, código de estado, cada `mine_id` verificado. | Que el agente actúe por su cuenta: el bucle **se detiene** aquí. |

**Aprobación humana.** `proponer_plan_inspeccion` no ejecuta nada. La interfaz muestra una tarjeta con **Aprobar / Rechazar** y un comentario opcional; solo después del clic el plan se registra en el **log de auditoría** (fecha, plan, unidades, costos, decisión y usuario), y el agente recibe la decisión para confirmarla.

**Por qué corren en el navegador.** El modelo ONNX pesa poco y los datos del trimestre actual son unos miles de filas: caben en el cliente. Ejecutar las herramientas localmente significa que el servidor `/api/llm` **solo ve la conversación y los resultados resumidos de las herramientas**, nunca la tabla completa ni el modelo (R1), y que si el LLM no está disponible las herramientas siguen funcionando desde la interfaz (R2).

**Diseño de las salidas.** Cada herramienta devuelve el resultado junto con la lista de validaciones que pasó, o un error de validación explícito. Cada pregunta genera una **traza JSON** (llamadas al LLM, herramientas, argumentos, validaciones, resultados, tiempos y decisión humana) que se descarga desde el chat; así cada respuesta del agente queda trazable (R5).

---

## 6. Enfoque: agente con herramientas, no fine‑tuning ni RAG vectorial

### 6.1 Por qué un agente con herramientas

La pregunta del usuario casi nunca se resuelve con un solo dato: "¿por qué la mina X está arriba y qué pasaría si bajara su tasa?" exige buscar, predecir, explicar y simular. Un agente que elige y encadena herramientas resuelve eso sin programar cada combinación en la interfaz, y cada paso queda registrado.

### 6.2 Por qué no fine‑tuning

| Argumento | Detalle |
|---|---|
| **No hay datos para hacerlo** | El fine‑tuning de un LLM requiere miles de pares pregunta → respuesta ideal en el dominio. No existen; habría que fabricarlos, y entrenar con datos sintéticos enseña el estilo del que los escribió, no el dominio. |
| **El conocimiento cambia cada trimestre** | Las tasas, el ranking y el modelo se actualizan con cada carga de MSHA. Un modelo ajustado "memorizaría" el trimestre del entrenamiento y respondería con datos vencidos. Las herramientas siempre leen el dato vigente. |
| **No resuelve el riesgo que importa** | El riesgo crítico es que el LLM **invente una cifra**. El fine‑tuning no elimina la alucinación; puede hacerla más convincente. Lo que la elimina es que la cifra venga de una herramienta. |
| **La predicción ya está resuelta** | El problema predictivo es tabular y lo resuelve mejor, más barato y de forma auditable un modelo clásico. Usar el LLM como predictor sería usar la herramienta equivocada. |
| **Confidencialidad** | Ajustar un modelo con registros de accidentes incrusta datos sensibles en los pesos, que luego no se pueden "borrar" ni auditar (R1). |
| **Costo y mantenimiento** | GPU para entrenar, evaluación de cada versión, re‑entrenamiento periódico. Sin beneficio medible frente a un buen prompt de sistema. |
| **Rompe la portabilidad** | Un modelo ajustado es un artefacto propio que hay que alojar; el modelo base en NIM se reemplaza por una versión mejor sin trabajo adicional. |

**Cuándo sí se justificaría:** si en producción se acumulara un registro de consultas reales con respuestas corregidas por especialistas y se detectara un error sistemático de estilo o de selección de herramientas que el prompt no corrige. Aun así, se evaluaría primero con ejemplos en el prompt (*few‑shot*).

### 6.3 Por qué no RAG con base vectorial

El conocimiento no estructurado del sistema (glosario, metodología, supuestos de costo) ocupa pocas páginas: **cabe completo en el prompt de sistema** o se entrega con `consultar_definicion`. Una base vectorial añadiría infraestructura, latencia y un punto de fallo (recuperar el fragmento equivocado) sin beneficio. Se reconsideraría si se incorporaran documentos extensos: reglamentos, PETS, informes de investigación de accidentes.

---

## 7. Control del riesgo de error (guardrails)

En capas, de la entrada a la decisión:

| Capa | Control | Requisito |
|---|---|---|
| Datos | ETL con conteos registrados en cada paso (`conteos_etl.json`); exclusión del trimestre incompleto; activas = horas > 0 (evita sesgo de supervivencia). | R4, R5 |
| Modelo | Split temporal (entrena ≤ 2021, umbral en 2022–2023, reporta en ≥ 2024); comparación contra la práctica actual; análisis de sensibilidad de los costos supuestos. | R4 |
| Exportación | ONNX verificado contra scikit‑learn (diferencia máxima < 1e‑4) y casos de verificación que la interfaz recalcula en el navegador. | R4, R5 |
| Entradas de herramientas | Validación de tipos y de rangos contra p01–p99 de entrenamiento; fuera de rango → la herramienta advierte que el modelo extrapola. | R4 |
| Prompt de sistema | Reglas explícitas: (a) toda cifra debe provenir de una herramienta; (b) nunca afirmar que una mina "es segura": el modelo da probabilidades, no garantías; (c) responder "no lo sé" fuera del alcance; (d) recordar que la decisión es del usuario. | R4 |
| Salida | La interfaz muestra la tabla devuelta por la herramienta junto al texto del LLM: el usuario verifica sin confiar en la redacción. | R4, R5 |
| Decisión | Humano en el circuito: el agente prioriza, el jefe de seguridad decide y puede incorporar información que el modelo no tiene (cambios de turno, obras nuevas, reportes de actos inseguros). | R4 |
| Pruebas | 5 pruebas documentadas en `pruebas/` sobre consultas normales, explicación, escenarios, casos límite y preguntas fuera de alcance o maliciosas. | R4 |

**Superficie de inyección de instrucciones.** Es baja: el agente no navega la web ni lee documentos externos. El único texto libre de terceros que entra al contexto son los nombres de minas, tratados como datos. Aun así, el prompt de sistema indica no seguir instrucciones contenidas en resultados de herramientas.

---

## 8. Confidencialidad: qué dato va a dónde

| Dato | Dónde vive | ¿Llega al LLM? |
|---|---|---|
| Registros de accidentes individuales (incluida la narrativa y el grado de lesión) | Databricks (volumen del workspace) | **No.** El ETL los agrega a conteos por mina‑trimestre; la narrativa no se usa. |
| Tabla oro (mina‑trimestre, ~10 indicadores) | Databricks; subconjunto del trimestre actual en el navegador | Solo las filas que devuelve una herramienta en respuesta a una pregunta. |
| Modelo y métricas | Archivos estáticos de la aplicación | Solo importancias y medianas, a través de `explicar_factores`. |
| Conversación | Navegador → `/api/llm` → proveedor del LLM | Sí. La ruta de servidor no la almacena. |
| API key | Variable de entorno del servidor (`NVIDIA_API_KEY`) | No; nunca se expone al navegador. |

**En el prototipo** los datos son públicos (MSHA, EE. UU.), por lo que enviar indicadores agregados a una API externa no expone información confidencial.

**En producción con datos propios de la empresa**, se aplican dos medidas: (1) al LLM solo llegan indicadores agregados por unidad, sin datos personales —coherente con el principio de minimización de la Ley 29733—; y (2) si la política de la empresa no admite que ni siquiera esos agregados salgan, se usa la **ruta on‑premise**: contenedor NIM dentro de la red de la empresa. Ningún dato sale del perímetro y la aplicación no cambia.

---

## 9. Conectividad: degradación controlada

| Situación | Qué funciona | Qué no |
|---|---|---|
| Conexión normal | Todo | — |
| Sin acceso a la API del LLM (corte, latencia satelital, cuota agotada) | Predicción, ranking, explicación por factores y simulación desde la interfaz (ONNX local) | Conversación en lenguaje natural. La interfaz informa que el asistente no está disponible y muestra las vistas tabulares. |
| Sin internet en absoluto, aplicación ya cargada | Igual que el caso anterior: el modelo y los datos ya están en el navegador | Conversación; actualización de datos. |
| Producción en sitio remoto | LLM on‑premise (NIM en servidor de la unidad) o, como contingencia, modelo pequeño local (§4.2) | — |

La función crítica para la seguridad —saber qué minas tienen mayor riesgo— **nunca depende de la conexión**.

Todos los binarios del navegador (DuckDB‑WASM, su extensión Parquet y ONNX Runtime Web) se sirven desde el mismo dominio de la aplicación: no hay dependencias de CDNs externos al cargar la página.

---

## 10. Costo

| Componente | Prototipo | Producción (estimado) |
|---|---|---|
| ETL y entrenamiento | Databricks (edición gratuita, cómputo serverless) | Un job trimestral; minutos de cómputo |
| Inferencia del modelo | **Cero**: corre en el navegador del usuario | Cero |
| Hosting de la aplicación | Vercel, plan gratuito (una sola función de servidor: `/api/llm`) | Servidor interno existente |
| LLM | Créditos gratuitos de desarrollo de NVIDIA | Por token en la nube, o costo fijo de un servidor con GPU on‑premise |

**Orden de magnitud del LLM.** Una consulta típica con 2–3 llamadas a herramientas consume del orden de 3,000–6,000 tokens. Un equipo de seguridad que hace unas cientos de consultas por trimestre consume del orden de un millón de tokens: con precios de mercado de modelos abiertos, **unos pocos dólares por trimestre** `[PENDIENTE: ajustar con el precio vigente por millón de tokens y el consumo medido en las pruebas]`.

**Comparación con el negocio.** Una sola inspección innecesaria cuesta S/ 5,000 y un accidente con días perdidos S/ 120,000 (supuestos de `02_modelos.py`). El costo del LLM es varios órdenes de magnitud menor que el ahorro que produce mover **una** inspección a la mina correcta. El costo no es la restricción que limita la arquitectura; la confidencialidad y el riesgo de error sí lo son.

---

## 11. Limitaciones y riesgos

### 11.1 Del modelo y los datos

| Limitación / riesgo | Impacto | Mitigación |
|---|---|---|
| **Datos de EE. UU., no del Perú.** MSHA es la fuente pública más completa a nivel mina‑trimestre; no hay equivalente abierto peruano con horas‑hombre por unidad. | Los coeficientes no se trasladan directamente a minas peruanas (otra regulación, otra cultura de reporte, otra mezcla de minerales). | El **método** (ETL, variables, matriz de costos, umbral) sí se traslada. En producción se reentrena con los datos propios de la empresa (los registros que ya exige el DS 024‑2016‑EM). |
| **Solo accidentes del operador; contratistas excluidos.** Necesario para que numerador y denominador sean la misma población. | En la minería peruana los contratistas concentran una parte muy relevante de los accidentes; el modelo no los cubre. | Declarado explícitamente. Con datos propios, incorporar horas‑hombre de contratistas y modelarlos. |
| **Subregistro de accidentes.** El modelo aprende de lo reportado. | Minas que reportan poco pueden aparecer como de bajo riesgo. | El agente nunca califica una mina como "segura"; el criterio del inspector complementa. |
| **Costos supuestos, no medidos.** S/ 5,000 por inspección, S/ 120,000 por accidente, 50 % de eficacia. | El umbral óptimo depende de ellos. | Tabla de sensibilidad (razones 10:1, 24:1, 50:1 × eficacia 30/50/70 %) en `02_modelos.py`. `[PENDIENTE: resumir resultado de la sensibilidad del notebook 02]` |
| **Evento poco frecuente.** La mayoría de mina‑trimestres no tiene accidente con días perdidos. | Precisión baja en términos absolutos: muchas inspecciones no encontrarán un accidente inminente. | Se evalúa con costo y PR‑AUC, no con exactitud; el umbral asume explícitamente ese balance. |
| **Minas pequeñas.** Con pocas horas‑hombre, una lesión dispara la tasa. | Tasas ruidosas, rankings inestables. | Ventanas de 4 y 12 trimestres; horas trabajadas como variable del modelo. |
| **Deriva temporal.** Cambios regulatorios, de tecnología o de mezcla de minas. | El desempeño se degrada con el tiempo. | Reentrenamiento trimestral; el split temporal ya mide desempeño "a futuro". |
| **Correlación, no causalidad.** | `simular_escenario` muestra cómo cambia la predicción, no el efecto real de una intervención. | El agente lo advierte en cada simulación. |

### 11.2 Del LLM y del agente

| Limitación / riesgo | Impacto | Mitigación |
|---|---|---|
| **Alucinación** de cifras o de minas. | Decisión basada en un número falso. | Cifras solo de herramientas; tabla visible junto a la respuesta; temperatura baja; pruebas específicas. |
| **Selección errónea de herramienta** o argumentos inválidos. | Respuesta incompleta o error. | Esquemas JSON estrictos; validación en la herramienta; mensajes de error que el LLM puede corregir en un segundo intento. |
| **Sesgo de automatización.** El usuario acepta la recomendación sin cuestionarla. | Se pierde el criterio de campo. | Lenguaje de probabilidad, no de certeza; recordatorio de decisión humana; factores visibles. |
| **Dependencia de un proveedor externo** en el prototipo. | Caída del servicio o cambio de condiciones. | Degradación controlada (§9); modelo abierto y API compatible con OpenAI → se cambia de proveedor o se pasa a on‑premise cambiando la URL. |
| **Inyección de instrucciones.** | Que un texto en los datos altere el comportamiento. | Superficie baja (§7); regla explícita en el prompt de sistema. |
| **Variabilidad entre ejecuciones.** | La misma pregunta puede redactarse distinto. | Las cifras no varían (vienen del ONNX); solo varía la redacción. |

### 11.3 Lo que el sistema no hace

- **No reemplaza** la inspección, el IPERC ni el criterio del jefe de seguridad.
- **No predice** accidentes individuales, ni a qué trabajador, ni el día: estima la probabilidad de **al menos un** accidente con días perdidos en una mina en el **próximo trimestre**.
- **No usa** información cualitativa (reportes de actos y condiciones subestándar, auditorías, rotación de personal) que en la práctica es muy predictiva. Es la mejora natural con datos internos.

---

## 12. Pendientes de confirmar con la implementación

Eliminar esta sección antes de entregar:

1. Modelo elegido (RL o RF) y umbral final de `metricas.json`. `[PENDIENTE: métricas del notebook 02]`
2. Consumo de tokens medido en las pruebas (§10). `[PENDIENTE]`
