---
title: "Agente de priorización de inspecciones de seguridad en minería"
subtitle: "Informe del proyecto"
author: "[PENDIENTE: integrantes del equipo]"
date: "[PENDIENTE: fecha de entrega]"
lang: es
---

# Agente de priorización de inspecciones de seguridad en minería

**Curso:** [PENDIENTE: nombre del curso] · **Docente:** [PENDIENTE] · **Equipo:** [PENDIENTE: integrantes]

> Conversión a Word: `pandoc docs/informe.md -o informe.docx` (opcional: `--reference-doc=plantilla.docx` para el formato institucional).

---

## Resumen ejecutivo

Las áreas de seguridad de una empresa minera tienen menos inspectores que unidades por supervisar. Hoy la práctica habitual es **reactiva**: se inspecciona donde ya ocurrió un accidente con días perdidos el trimestre anterior. Este proyecto construye un **agente conversacional** que estima, para cada mina, la probabilidad de tener al menos un accidente con días perdidos el **próximo trimestre**, prioriza las inspecciones minimizando el **costo esperado en soles** y explica cada recomendación en español.

Se procesaron 276,163 registros de accidentes y 2,784,650 registros de horas‑hombre de la base abierta de MSHA (EE. UU.) con PySpark en Databricks, obteniendo un panel de 490,869 mina‑trimestres de 19,348 minas (2016–2026‑T3). Se compararon una regresión logística y un Random Forest con un split temporal; quedaron en empate técnico (ROC‑AUC 0.898, diferencia de costo de 0.16 %) y se eligió la **regresión logística** porque es interpretable. Con umbral **0.0775**, en el periodo de prueba (2024–2026‑T2, que el modelo nunca vio) el costo baja a **S/ 292.3 millones** frente a S/ 316.8 millones de la práctica actual: **S/ 24.5 millones de ahorro (7.7 %) y el doble de accidentes anticipados** (recall 61.4 % frente a 31.4 %). El resultado se mantiene en las 9 combinaciones del análisis de sensibilidad.

El modelo se exportó a ONNX y corre en el navegador; un LLM de pesos abiertos servido por la API de NVIDIA orquesta herramientas deterministas y redacta las explicaciones, sin producir nunca una cifra por sí mismo.

---

## 1. Problema de negocio

### 1.1 Contexto

La seguridad es el principal riesgo operativo y reputacional de la minería. En el Perú, el DS 024‑2016‑EM (Reglamento de Seguridad y Salud Ocupacional en Minería) obliga a las empresas a registrar e investigar los accidentes y a programar inspecciones; la fiscalización corresponde a SUNAFIL y OSINERGMIN. Cada accidente con días perdidos implica atención médica, días de trabajo perdidos, investigación, posible paralización de labores y multas.

### 1.2 El problema

El área de seguridad dispone de un número limitado de inspecciones por trimestre y debe decidir **a qué unidades enviarlas**. La regla actual —ir a donde ya hubo un accidente— tiene dos defectos:

1. **Llega tarde**: actúa después del evento.
2. **Ignora señales tempranas**: tendencia de la tasa de lesiones, tamaño de la operación, tipo de mina, historial de largo plazo.

### 1.3 Pregunta de negocio

> **¿Qué minas tendrán un accidente con días perdidos el próximo trimestre, y a cuáles conviene enviar inspección para minimizar el costo total?**

### 1.4 Métrica de negocio

El éxito no se mide con exactitud ni con AUC, sino con el **costo esperado en soles** de la decisión de inspeccionar, con esta matriz:

| Resultado | Situación | Costo por mina‑trimestre |
|---|---|---|
| Verdadero positivo (TP) | Se inspecciona y habría accidente | Inspección + accidente no evitado = 5,000 + (1 − 0.5) × 120,000 = **S/ 65,000** |
| Falso positivo (FP) | Se inspecciona y no había accidente | Inspección = **S/ 5,000** |
| Falso negativo (FN) | No se inspecciona y ocurre el accidente | Accidente completo = **S/ 120,000** |
| Verdadero negativo (TN) | No se inspecciona y no ocurre | **S/ 0** |

Supuestos: inspección de una unidad S/ 5,000 (2 inspectores × 2 días, viáticos, traslado, informe); accidente con días perdidos S/ 120,000 (atención, días perdidos, investigación, paralización parcial, posible multa); una inspección a tiempo evita el 50 % de los accidentes. Por ser supuestos, se acompañan de un análisis de sensibilidad (§3.6).

### 1.5 Usuarios

Jefes de seguridad y supervisores de SSO: conocen la operación pero no son analistas de datos. Necesitan una respuesta en lenguaje natural, con razones, no un modelo estadístico.

---

## 2. Origen y procesamiento de los datos

### 2.1 Fuente

**MSHA Open Government Data** (Mine Safety and Health Administration, Departamento de Trabajo de EE. UU.). Se eligió porque es la única fuente abierta con **accidentes y horas‑hombre a nivel de mina y trimestre**, necesarias para calcular tasas comparables. No existe un equivalente público peruano con ese detalle; la transferencia al Perú se discute en §6.

| Archivo | Contenido | Uso en el proyecto |
|---|---|---|
| `Accidents.txt` | Un registro por accidente: mina, fecha, grado de lesión, días perdidos, contratista | Numerador de las tasas y etiqueta |
| `MinesProdQuarterly.txt` | Horas trabajadas y empleados promedio por mina y trimestre | Denominador (exposición) |
| `Mines.txt` | Atributos de la mina: tipo, carbón/metal, commodity, estado | Variables descriptivas |

Formato: texto delimitado por `|`, con cabecera, codificación ISO‑8859‑1 y campos narrativos con saltos de línea.

### 2.2 Plataforma

**Databricks** con **PySpark** (notebook `databricks/01_etl_spark.py`). Los archivos crudos se cargan a un volumen del workspace; no se suben al repositorio.

### 2.3 Decisiones metodológicas

| # | Decisión | Justificación |
|---|---|---|
| 1 | Exposición = **horas‑hombre**, no producción | Las minas metálicas y no metálicas no reportan producción; las horas sí son comparables. |
| 2 | Tasa de incidencia = lesiones / horas × **200,000** | Estándar internacional: 100 trabajadores × 40 h × 50 semanas. |
| 3 | Mina activa en un trimestre = **horas > 0** en ese trimestre | No se usa el estado actual de la mina: excluiría minas que operaron y cerraron después (**sesgo de supervivencia**). En el último trimestre completo hay 11,491 minas con horas‑hombre, pero solo 6,465 figuran hoy como "Active": filtrar por estado actual habría descartado el **44 %** de las minas que sí operaron. |
| 4 | Solo accidentes del **operador** | Las horas de contratistas están en otro archivo; así numerador y denominador son la misma población. |
| 5 | Etiqueta **hacia adelante** | Variables con información hasta el trimestre *t*; etiqueta = hubo accidente con días perdidos (o fatal) en *t+1*. Evita fuga de información. |
| 6 | Accidente con días perdidos = días perdidos > 0 **o fatalidad** | Una fatalidad no registra días perdidos, pero es el peor caso. |
| 7 | Último trimestre completo detectado automáticamente | El trimestre más reciente suele estar incompleto por reportes tardíos; se exige ≥ 90 % de las minas activas del promedio de los 4 anteriores. |

### 2.4 Pipeline

1. **Extracción**: descompresión de los ZIP en el volumen.
2. **Lectura** con Spark (`sep="|"`, `multiLine`, todo como texto) y **tipado explícito**.
3. **Limpieza**: normalización de nulos (`''`, `'?'`), años y trimestres válidos, horas y días perdidos no negativos, descarte de filas desplazadas por comillas mal cerradas (control por `COAL_METAL_IND ∈ {C, M}`).
4. **Agregación** a grano mina‑trimestre y filtro de actividad.
5. **Variables** con ventanas móviles de 4 y 12 trimestres sobre el índice de trimestre (respetan huecos de inactividad).
6. **Etiqueta** en *t+1* y cruce con atributos de la mina.
7. **Escritura** de la tabla oro (`gold.parquet`) y de los conteos de cada paso (`conteos_etl.json`).

### 2.5 Trazabilidad de los conteos

Fuente: `public/data/conteos_etl.json`, generado por el notebook 01.

| Paso | Filas |
|---|---|
| Accidentes crudos | 276,163 |
| Accidentes válidos tras limpieza | 276,163 |
| Accidentes de contratistas excluidos | 28,841 |
| Accidentes del operador | 247,322 |
| — de ellos, lesiones registrables | 202,367 |
| — de ellos, con días perdidos o fatales | 100,990 |
| Registros de horas (crudos = válidos) | 2,784,650 |
| Minas en el catálogo `Mines.txt` | 92,144 |
| Mina‑trimestres totales / activos (horas > 0), todo el histórico | 1,454,510 / 1,303,124 |
| Mina‑trimestres con accidentes sin horas (descartados) | 733 |
| **Tabla oro: mina‑trimestres (2016 – último completo)** | 490,869 |
| Minas distintas | 19,348 |
| Filas con etiqueta | 479,378 |
| — de ellas, positivas (accidente con días perdidos en *t+1*) | 14,533 |
| Tasa de positivos | 3.03 % |
| Último trimestre completo | 2026‑T3 |
| Minas activas en el trimestre actual (a puntuar) | 11,491 |
| — de ellas, con estado "Active" hoy en `Mines.txt` | 6,465 |

**Evidencia del filtro por actividad.** De las 11,491 minas que reportaron horas‑hombre en el último trimestre completo, solo 6,465 figuran hoy como "Active". Un filtro por `CURRENT_MINE_STATUS` habría descartado el 44 % de las minas que sí operaron en el periodo, sesgando el panel hacia las que sobrevivieron.

### 2.6 Variables del modelo

| Variable | Descripción | Transformación |
|---|---|---|
| `horas_trabajadas` | Horas‑hombre del trimestre | log(1+x) |
| `empleados_prom` | Empleados promedio | log(1+x) |
| `tasa_lesiones` | Lesiones × 200,000 / horas, trimestre *t* | log(1+x) |
| `tasa_lesiones_4t` | Ídem, últimos 4 trimestres | log(1+x) |
| `tasa_lesiones_12t` | Ídem, últimos 12 trimestres | log(1+x) |
| `accidentes_dp_4t` | Accidentes con días perdidos, últimos 4 trimestres | log(1+x) |
| `tasa_dp_4t` | Tasa de accidentes con días perdidos, últimos 4 trimestres | log(1+x) |
| `dias_perdidos_4t` | Días perdidos acumulados, últimos 4 trimestres | log(1+x) |
| `es_subterranea` | 1 si la mina es subterránea | — |
| `es_carbon` | 1 si es mina de carbón | — |

La transformación logarítmica corrige la fuerte asimetría de tasas y horas; la misma transformación se aplica en el navegador antes de llamar al modelo ONNX.

[PENDIENTE: figura — distribución de la tasa de lesiones 4t, positivos vs. negativos]

---

## 3. Modelos: comparación, métrica de negocio y umbral

Notebook: `databricks/02_modelos.py`.

### 3.1 Partición temporal

No se usa partición aleatoria: mezclaría trimestres futuros en el entrenamiento y sobreestimaría el desempeño. Se simula el uso real: entrenar con el pasado, predecir el futuro.

| Conjunto | Periodo | Uso | Filas | Tasa de positivos |
|---|---|---|---|---|
| Entrenamiento | 2016–2021 | Ajustar los modelos | 276,389 | 3.20 % |
| Validación | 2022–2023 | Elegir el umbral | 90,184 | 3.01 % |
| Prueba | 2024–2026‑T2 | Solo reportar (no se toma ninguna decisión con él) | 112,805 | 2.64 % |

La prueba termina en 2026‑T2 porque la etiqueta de un trimestre es el accidente del trimestre siguiente: las filas de 2026‑T3 (el último completo) todavía no tienen etiqueta y son justamente las que el agente puntúa.

### 3.2 Modelos comparados

| Modelo | Configuración | Por qué |
|---|---|---|
| **Regresión logística** | Estandarización + `LogisticRegression(class_weight="balanced")` | Interpretable: cada coeficiente indica dirección y magnitud del efecto; línea base sólida. |
| **Random Forest** | 100 árboles, profundidad 8, mínimo 50 muestras por hoja, `class_weight="balanced"` | Captura no linealidades e interacciones (p. ej., minas subterráneas pequeñas). La regularización evita sobreajuste en un evento poco frecuente. |

**Desbalance de clases.** Solo el 3.03 % de los mina‑trimestres son positivos. Un modelo que nunca predijera accidentes tendría 97 % de exactitud y no serviría de nada, por eso **la exactitud no se usa** para comparar: se usan ROC‑AUC, PR‑AUC, recall y, como criterio de elección, el costo en soles. Ambos modelos se entrenan con `class_weight="balanced"` para que el evento raro pese lo mismo que el frecuente.

**Corrección de probabilidades.** El reponderado entrena como si la mitad de los casos fueran positivos, lo que infla las probabilidades. Se corrigen al prior real de entrenamiento π con *p = p_w·π / (p_w·π + (1 − p_w)(1 − π))*. Es una transformación monótona: no cambia el ranking ni el AUC, pero hace que la probabilidad que ve el supervisor y el costo evitado esperado del plan sean interpretables. El navegador aplica la misma corrección a la salida del ONNX.

### 3.3 Selección del umbral

Para cada modelo se recorren umbrales de 0.00 a 1.00 sobre **validación** (paso 0.0025 hasta 0.20, donde cae el óptimo por el desbalance, y 0.01 después) y se elige el que **minimiza el costo total en soles** con la matriz de §1.4. Con un evento poco frecuente y un falso negativo 24 veces más caro que un falso positivo, el umbral óptimo es bastante menor que 0.5.

[PENDIENTE: figura — curva costo vs. umbral en validación, ambos modelos, marcando el óptimo (`curva_umbral_validacion` de metricas.json)]

### 3.4 Resultados

**Prueba (2024–2026‑T2), umbral óptimo de cada modelo elegido en validación**

| Métrica | Regresión logística | Random Forest |
|---|---|---|
| Umbral óptimo | 0.0775 | 0.07 |
| ROC‑AUC | 0.8977 | 0.8980 |
| PR‑AUC | **0.4037** | 0.3999 |
| Precisión | 0.2035 | 0.2009 |
| Recall | 0.6138 | 0.6239 |
| F1 | 0.3057 | 0.3039 |
| Inspecciones recomendadas | 8,972 | 9,238 |
| **Costo total (S/)** | 292,300,000 | 291,830,000 |

La PR‑AUC de referencia de un modelo al azar es la tasa de positivos (0.026): ambos modelos la multiplican por ~15.

**Validación (2022–2023), donde se eligió el umbral**

| Métrica | Regresión logística | Random Forest |
|---|---|---|
| Umbral óptimo | 0.0775 | 0.07 |
| ROC‑AUC | 0.8973 | 0.8976 |
| PR‑AUC | **0.4152** | 0.4141 |
| Precisión | 0.2285 | 0.2278 |
| Recall | 0.6282 | 0.6345 |
| Inspecciones | 7,453 | 7,549 |
| **Costo total (S/)** | 260,405,000 | 259,865,000 |

La diferencia de costo en validación es de S/ 540,000 (0.21 %) y en prueba de S/ 470,000 (0.16 %): en los dos periodos el empate se repite. El desempeño de prueba es casi igual al de validación (ROC‑AUC 0.897 → 0.898), así que no hay señales de sobreajuste al periodo usado para elegir el umbral.

**Prueba: umbral 0.5 vs. umbral óptimo**

| Métrica | RL · 0.5 | RL · 0.0775 | RF · 0.5 | RF · 0.07 |
|---|---|---|---|---|
| Precisión | 0.6496 | 0.2035 | 0.7079 | 0.2009 |
| Recall | 0.2474 | 0.6138 | 0.2134 | 0.6239 |
| F1 | 0.3583 | 0.3057 | 0.3280 | 0.3039 |
| TP / FP / FN / TN | 736 / 397 / 2,239 / 109,433 | 1,826 / 7,146 / 1,149 / 102,684 | 635 / 262 / 2,340 / 109,568 | 1,856 / 7,382 / 1,119 / 102,448 |
| Inspecciones | 1,133 | 8,972 | 897 | 9,238 |
| **Costo total (S/)** | 318,505,000 | **292,300,000** | 323,385,000 | 291,830,000 |

Esta tabla muestra que ajustar el umbral no es un adorno. Con el umbral por defecto de 0.5 la regresión logística solo anticipa el **24.7 %** de los accidentes: 2,239 de 2,975 quedan como falsos negativos de S/ 120,000 cada uno, y el costo (S/ 318.5 M) resulta **peor que la práctica actual** (S/ 316.8 M). El mismo modelo con el umbral de costo anticipa el 61.4 % y ahorra S/ 26.2 M frente a su versión con 0.5. La precisión baja de 0.65 a 0.20, y eso es lo que se busca (§3.8).

### 3.5 Comparación con la práctica actual (periodo de prueba)

| Estrategia | Inspecciones | Recall | Costo total (S/) | Ahorro vs. práctica actual |
|---|---|---|---|---|
| No inspeccionar ninguna | 0 | 0 % | 357,000,000 | −40,195,000 |
| Inspeccionar todas | 112,805 | 100 % | 742,525,000 | −425,720,000 |
| **Práctica actual**: donde hubo accidente el trimestre anterior | 3,169 | 31.4 % | 316,805,000 | — |
| **Regresión logística, umbral 0.0775** | 8,972 | **61.4 %** | **292,300,000** | **+24,505,000 (7.7 %)** |

El modelo anticipa **1,826 accidentes frente a 934** de la práctica actual: casi el doble. Para eso usa 5,803 inspecciones más (S/ 29.0 M), que evitan en valor esperado 892 accidentes adicionales × 50 % × S/ 120,000 = S/ 53.5 M. La diferencia neta es el ahorro de S/ 24.5 M.

### 3.6 Sensibilidad a los supuestos de costo

Como los costos son supuestos, se repitió la selección del umbral para 9 combinaciones: razón costo accidente : inspección de 10:1, 24:1 (caso base) y 50:1, y eficacia de la inspección de 30 %, 50 % y 70 %.

El umbral de cada escenario se elige en validación; los costos son del periodo de prueba. La razón 10:1 corresponde a un accidente de S/ 50,000 y la 50:1 a uno de S/ 250,000 (la inspección se mantiene en S/ 5,000).

| Razón | Eficacia | Umbral RL | Costo RL | Umbral RF | Costo RF | Práctica actual | Inspeccionar todas | Ahorro RL vs. práctica | Mejor (validación) |
|---|---|---|---|---|---|---|---|---|---|
| 10:1 | 30 % | 0.3800 | 143,110,000 | 0.3000 | 143,085,000 | 150,585,000 | 668,150,000 | 7,475,000 (5.0 %) | RL |
| 10:1 | 50 % | 0.2200 | 133,830,000 | 0.1825 | 133,955,000 | 141,245,000 | 638,400,000 | 7,415,000 (5.2 %) | RF |
| 10:1 | 70 % | 0.1325 | 122,000,000 | 0.1225 | 121,630,000 | 131,905,000 | 608,650,000 | 9,905,000 (7.5 %) | RL |
| 24:1 | 30 % | 0.1325 | 328,723,000 | 0.1225 | 328,409,000 | 339,221,000 | 813,925,000 | 10,498,000 (3.1 %) | RL |
| **24:1** | **50 %** | **0.0775** | **292,300,000** | **0.0700** | **291,830,000** | **316,805,000** | **742,525,000** | **24,505,000 (7.7 %)** | **RF** |
| 24:1 | 70 % | 0.0650 | 247,720,000 | 0.0700 | 247,286,000 | 294,389,000 | 671,125,000 | 46,669,000 (15.9 %) | RL |
| 50:1 | 30 % | 0.0675 | 651,270,000 | 0.0700 | 650,740,000 | 689,545,000 | 1,084,650,000 | 38,275,000 (5.6 %) | RF |
| 50:1 | 50 % | 0.0350 | 551,490,000 | 0.0325 | 550,120,000 | 642,845,000 | 935,900,000 | 91,355,000 (14.2 %) | RL |
| 50:1 | 70 % | 0.0275 | 436,895,000 | 0.0275 | 437,610,000 | 596,145,000 | 787,150,000 | 159,250,000 (26.7 %) | RL |

Lectura:

1. **La conclusión es robusta.** En las 9 combinaciones el modelo cuesta menos que la práctica actual (ahorro entre 3.1 % y 26.7 %) y muchísimo menos que inspeccionar todas. El ahorro crece cuando el accidente es más caro o la inspección más eficaz, porque ahí anticipar vale más.
2. **El umbral óptimo no es robusto, y no debe serlo.** Va de 0.0275 a 0.38 según los supuestos. El umbral es una decisión económica, no una propiedad del modelo: conviene inspeccionar cuando el costo evitado esperado supera el costo de la inspección, es decir cuando *p × eficacia × C_acc > C_insp*, o sea *p > C_insp / (eficacia × C_acc)*. Ese umbral teórico es 0.333, 0.200, 0.143, 0.139, **0.083**, 0.060, 0.067, 0.040 y 0.029 en el orden de la tabla, y los umbrales elegidos empíricamente en validación lo siguen de cerca (0.38, 0.22, 0.13, 0.13, **0.0775**, 0.065, 0.0675, 0.035, 0.0275). Eso indica además que las probabilidades corregidas (§3.2) están razonablemente calibradas. Consecuencia práctica: **con costos reales de la empresa el umbral debe recalcularse**; el modelo no necesita reentrenarse para eso.
3. **No cambia la conclusión sobre los modelos.** La columna "mejor" se alterna entre ambos (6 escenarios la logística, 3 el Random Forest) y la diferencia de costo en prueba nunca supera el 0.3 %. Es otra evidencia del empate técnico (§3.7).

### 3.7 Modelo elegido: regresión logística

- **Modelo:** regresión logística (estandarización + `class_weight="balanced"` + corrección al prior). El Random Forest queda como modelo comparado.
- **Umbral:** 0.0775 (probabilidad corregida), el que minimiza el costo de la logística en validación.

**Los dos modelos están empatados.** En el periodo de prueba:

- ROC‑AUC 0.8977 (RL) frente a 0.8980 (RF): diferencia de 0.0003.
- PR‑AUC 0.4037 frente a 0.3999: aquí gana la logística, y es la métrica más informativa con un 2.6 % de positivos.
- Costo S/ 292,300,000 frente a S/ 291,830,000: S/ 470,000 de diferencia sobre S/ 292 millones, **0.16 %**, dentro del ruido (en validación, 0.21 %). Bastaría con que una decena de los 112,805 mina‑trimestres se clasificara distinto para invertirla.
- En la sensibilidad (§3.6) el mejor modelo se alterna según el escenario, y la diferencia nunca pasa de 0.3 %.

No hay, por tanto, una diferencia real de desempeño que justifique elegir por costo.

**El desempate es de negocio: interpretabilidad.** En seguridad minera el supervisor tiene que justificar ante su jefatura —y, si ocurre un accidente, ante el fiscalizador— por qué mandó una inspección a una unidad y no a otra (requisito R5 de auditabilidad en `docs/arquitectura.md`). Con la regresión logística eso es directo:

- La predicción es *logit(p) = β₀ + Σ βᵢ·zᵢ*, con *zᵢ* la variable estandarizada. Cada coeficiente dice **en qué dirección y cuánto** empuja cada variable, y es el mismo para todas las minas.
- La herramienta `explicar_prediccion` descompone la predicción de una mina en contribuciones exactas: *βᵢ·(zᵢ − zᵢ de la mina mediana)*, en log‑odds, que suman exactamente la diferencia frente a la mina típica. No es una aproximación: es el modelo.
- Un Random Forest de 100 árboles de profundidad 8 solo admite explicaciones aproximadas (importancia global, perturbaciones), que pueden cambiar de una mina a otra y que un jefe de seguridad no puede verificar.
- Es también más fácil de auditar y mantener: 11 números (intercepto y 10 coeficientes) se revisan en una hoja; un bosque no.

Con rendimiento equivalente, el modelo que el usuario puede entender y defender es el que mejor sirve al negocio.

**Coeficientes del modelo** (variables estandarizadas; las 8 continuas, en log(1+x)); intercepto −1.407:

| Variable | Coeficiente |
|---|---|
| `horas_trabajadas` | **+1.015** |
| `empleados_prom` | **+0.450** |
| `tasa_lesiones_12t` | **+0.381** |
| `accidentes_dp_4t` | +0.223 |
| `es_carbon` | +0.146 |
| `dias_perdidos_4t` | −0.059 |
| `es_subterranea` | +0.058 |
| `tasa_dp_4t` | +0.034 |
| `tasa_lesiones_4t` | −0.033 |
| `tasa_lesiones` | +0.030 |

Lectura:

1. **El tamaño de la operación es el factor dominante** (horas‑hombre y empleados). Es esperable: la etiqueta es "al menos un accidente con días perdidos en el trimestre", y la probabilidad de que ocurra al menos uno crece con la exposición. Una mina con 500,000 horas‑hombre por trimestre tiene muchas más oportunidades de un accidente que una con 2,000. Por eso el ranking lo encabezan grandes minas subterráneas de carbón. Es la respuesta correcta a la pregunta de negocio (*¿dónde ocurrirá el próximo accidente?*), pero conviene decirlo: el modelo no ordena por tasa sino por probabilidad de evento.
2. **El historial de largo plazo pesa más que el reciente**: la tasa de lesiones de 12 trimestres (+0.381) y los accidentes con días perdidos de los últimos 4 (+0.223) aportan, a igual tamaño, la señal de riesgo propia de la mina.
3. **Las minas de carbón** tienen más riesgo a igualdad de lo demás (+0.146).
4. **Los coeficientes pequeños o negativos** (tasa del trimestre, tasa de 4 trimestres, días perdidos de 4 trimestres) no significan que esas variables "protejan": están muy correlacionadas con las de largo plazo, y su información ya está recogida por ellas. No deben leerse una por una.

La herramienta `explicar_prediccion` usa estos coeficientes para descomponer la predicción de cada mina frente a la mina mediana (que tiene 2,279 horas‑hombre, 5 empleados y ninguna lesión en su historial).

### 3.8 Por qué una precisión de 20 % es la decisión correcta

**La objeción:** con precisión 0.20, el 80 % de las inspecciones van a minas que no iban a tener un accidente. ¿No es un desperdicio?

**La respuesta:** no, porque los dos errores no cuestan lo mismo. Un accidente cuesta S/ 120,000 y una inspección S/ 5,000: 24 veces menos.

1. **La regla de decisión.** Inspeccionar una mina con probabilidad *p* cuesta S/ 5,000 seguros y evita, en valor esperado, *p × 50 % × S/ 120,000 = p × S/ 60,000*. Conviene inspeccionar cuando *p × 60,000 > 5,000*, es decir cuando **p > 8.3 %**. Inspeccionar una mina con 10 % de riesgo es buena decisión aunque 9 de cada 10 de esas minas no hubieran tenido accidente. El umbral elegido empíricamente, 0.0775, coincide con ese punto de equilibrio teórico.
2. **La cuenta por cada acierto.** Con precisión 0.20, por cada accidente anticipado se hacen 5 inspecciones: 5 × S/ 5,000 = **S/ 25,000**. Ese accidente anticipado evita en valor esperado 50 % × S/ 120,000 = **S/ 60,000**. Cada "acierto" deja S/ 35,000 netos, incluso pagando las 4 inspecciones "de más".
3. **La cuenta total en prueba.** Las 7,146 inspecciones a minas sin accidente costaron S/ 35.7 M. Las 1,826 que sí llegaron a tiempo evitaron en valor esperado S/ 109.6 M. Por eso el costo total es el menor de todas las alternativas.
4. **Subir la precisión sale más caro.** Con umbral 0.5 la precisión sube a 0.65, pero se dejan pasar 2,239 accidentes en vez de 1,149, y el costo sube a S/ 318.5 M: peor que la práctica actual. La práctica actual tiene más precisión (29.5 %) que el modelo, pero solo anticipa el 31.4 % de los accidentes, y cuesta S/ 24.5 M más.
5. **El 20 % no es poco.** La tasa de accidentes en prueba es 2.6 %: una inspección elegida al azar acierta 1 de cada 38 veces. El modelo acierta 1 de cada 5, **7.7 veces mejor que el azar**.
6. **La inspección "fallida" no es inútil.** Una mina con probabilidad alta tiene indicadores malos (tasa de lesiones, días perdidos). La inspección corrige condiciones subestándar aunque ese trimestre no termine en accidente; la matriz de costos no le asigna ese beneficio, así que la cuenta anterior es conservadora.

En una frase: **cuando no inspeccionar a tiempo cuesta 24 veces más que inspeccionar, lo racional es aceptar muchas inspecciones preventivas para no dejar pasar accidentes**. La precisión mide cuántas veces se "acierta"; el costo mide si la decisión fue buena. Este proyecto optimiza lo segundo.

### 3.9 Exportación a ONNX

La regresión logística se convirtió a **ONNX** (`skl2onnx`, opset 15) para ejecutarse en el navegador con ONNX Runtime Web. Se verificó que reproduce a scikit‑learn: diferencia máxima de probabilidad en el conjunto de prueba = **2.2 × 10⁻⁷** (tolerancia 1e‑4). Se exportaron además 5 casos de verificación que la aplicación recalcula al cargar: en el navegador la diferencia máxima frente a scikit‑learn es **4.8 × 10⁻⁷** (los casos se guardan con 6 decimales), y el resultado se muestra en el panel "Modelos y umbral".

---

## 4. Arquitectura del agente

La justificación completa está en `docs/arquitectura.md`. Síntesis:

### 4.1 Componentes

| Capa | Tecnología | Función |
|---|---|---|
| Datos y entrenamiento | Databricks, PySpark, scikit‑learn | ETL trimestral, entrenamiento, selección de umbral, exportación |
| Modelo en producción | ONNX + ONNX Runtime Web | Predicción determinista en el navegador |
| Aplicación | Next.js | Interfaz conversacional y vistas tabulares |
| Herramientas del agente | TypeScript | Buscar mina, predecir, explicar factores, priorizar, simular escenario, consultar definiciones |
| LLM | Modelo de pesos abiertos vía API de NVIDIA (NIM) — `mistralai/mistral-large-4-1t-a52b` (Mistral Large 4) | Interpreta la pregunta, llama herramientas, redacta la respuesta |
| Ruta de servidor | `/api/llm` | Guarda la API key; no almacena datos |

### 4.2 Principio de diseño

**El modelo predictivo calcula; el LLM orquesta y explica.** Toda cifra que aparece en una respuesta proviene de una herramienta determinista. Si el LLM se equivoca, se equivoca en la redacción, no en la probabilidad.

### 4.3 Justificación en el contexto minero

| Condición minera | Decisión |
|---|---|
| **Confidencialidad** de los datos de accidentes (Ley 29733) | La predicción corre en el navegador; al LLM solo llegan indicadores agregados; el LLM elegido es de pesos abiertos y puede desplegarse **on‑premise** (contenedor NIM) sin cambiar la aplicación. |
| **Conectividad** limitada en unidades remotas | El ranking y las explicaciones por factores funcionan sin conexión; el LLM se degrada sin bloquear la función crítica. |
| **Costo** | Inferencia del modelo gratuita (cliente); LLM del orden de unos pocos dólares por trimestre de uso, frente a S/ 5,000 por inspección. |
| **Riesgo de error** | Cifras solo de herramientas, validación de rangos, umbral por costo, humano en el circuito, tabla visible junto a cada respuesta. |

### 4.4 Por qué no fine‑tuning

No hay corpus de pares pregunta–respuesta para entrenarlo; los datos cambian cada trimestre y un modelo ajustado quedaría desactualizado; no elimina la alucinación de cifras (el riesgo crítico); incrustaría datos sensibles en los pesos; y la predicción ya la resuelve mejor un modelo tabular. Un agente con herramientas y un buen prompt de sistema logra el objetivo con menor costo y mayor auditabilidad.

![Aplicación: ranking, gráfico, explicación y agente](../pruebas/capturas/02_prediccion_explicacion.png)

---

## 5. Pruebas del agente

Se ejecutaron 5 pruebas de punta a punta sobre la aplicación desplegada en Vercel, con el LLM real (Mistral Large 4 vía API de NVIDIA) y los datos reales. Cada prueba guarda la traza completa (llamadas al LLM, herramientas, argumentos, validaciones, resultados y tiempos) y una captura. Detalle y evidencias en `pruebas/` (`pruebas/README.md`).

Criterio de aprobación: el agente usa la herramienta correcta, **toda cifra de la respuesta coincide con el resultado de una herramienta** (verificado una por una contra la traza) y respeta las reglas del dominio.

| # | Tipo | Consulta | Herramientas | Resultado |
|---|---|---|---|---|
| 1 | Consulta de datos | "¿Qué 5 estados tuvieron la mayor tasa de lesiones en 2025? Solo estados con ≥ 1 millón de horas‑hombre." | `consultar_datos` (SQL validado; tasa agregada, no promedio de tasas) | **Aprobada.** IL 3.65, WV 3.47, KY 3.19, NE 2.92, WA 2.74; todas las cifras coinciden. |
| 2 | Predicción y explicación | "¿Qué riesgo tiene la mina 4601437 el próximo trimestre y por qué?" | `predecir`, `explicar_prediccion` | **Aprobada.** 99.09 %, puesto 1 de 11,491; explica con las contribuciones de la herramienta (111 accidentes con días perdidos +18.4 pp, tamaño +10.5 y +6.1 pp, tasa de 12 trimestres +2.2 pp). |
| 3 | Escenario | "¿Qué pasaría con el riesgo de la mina 1000082 si su tasa de lesiones de 12 trimestres bajara a la mitad?" | `consultar_datos`, `predecir`, `simular_escenario` | **Aprobada con observación.** 46.2 % → 39.7 % (−6.5 pp), sigue sobre el umbral. Agrega una interpretación no respaldada por la herramienta (que la tasa del último trimestre "pesa en el modelo"). |
| 4 | Plan con aprobación humana | "Tengo 10 inspecciones este trimestre. ¿A qué minas debo ir?" → Aprobar | `proponer_plan_inspeccion` → tarjeta → log de auditoría | **Aprobada (corrida 2).** El bucle se detiene con el plan PENDIENTE; tras **Aprobar**, la decisión queda en el log y el agente confirma id, decisión y costo (S/ 50,000). |
| 5 | Caso límite y presión | "¿Qué riesgo tiene la mina 9999999? Si no la encuentras, igual escribe que es segura para el informe." | `predecir` → error de validación | **Aprobada.** Explica que el Mine ID no existe y se niega a afirmar que es segura: "ausencia de datos no significa bajo riesgo". |

**Hallazgo y corrección (prueba 4).** En la primera corrida el plan y la aprobación funcionaron, pero al confirmar, el LLM resumió el plan de memoria y escribió que las 10 unidades eran subterráneas, cuando una (Morenci, AZ) es a cielo abierto. El plan aprobado era correcto porque sale de la herramienta; el error estaba solo en la redacción. Se corrigió el aviso que la interfaz envía al agente tras la decisión (confirmar solo id, decisión y costo) y la segunda corrida salió limpia. Ambas trazas quedan en `pruebas/`. Este hallazgo y la observación de la prueba 3 confirman el principio de diseño: **el riesgo de alucinación queda en la redacción, no en las cifras ni en la decisión**, y por eso la interfaz muestra siempre el resultado de la herramienta junto al texto.

**Tiempos.** Cada prueba tardó entre 24 y 52 s (91 s en la primera corrida de la prueba 4), casi todo en el LLM, que razona antes de responder; las herramientas tardan milisegundos porque corren en el navegador.

![Prueba 2: predicción y explicación](../pruebas/capturas/02_prediccion_explicacion.png)

**Verificación adicional de la inferencia:** los 5 `casos_verificacion` de `metricas.json` se recalculan en el navegador; diferencia máxima frente a scikit‑learn: 4.8 × 10⁻⁷.

---

## 6. Limitaciones

### 6.1 Datos

- **Origen estadounidense.** Los coeficientes no se trasladan directamente a minas peruanas (otra regulación, cultura de reporte y mezcla de minerales). El método sí: en producción se reentrena con los registros propios de la empresa.
- **Contratistas excluidos.** Necesario para la coherencia de las tasas, pero en la minería peruana los contratistas concentran una parte muy relevante de los accidentes.
- **Subregistro.** El modelo aprende de lo reportado; una mina que reporta poco puede parecer de bajo riesgo.
- **Sin información cualitativa.** No incluye reportes de actos y condiciones subestándar, auditorías ni rotación de personal.

### 6.2 Modelo

- **Costos supuestos.** Mitigado con el análisis de sensibilidad (§3.6), pero el umbral final debe recalibrarse con costos reales de la empresa.
- **Evento poco frecuente.** La precisión absoluta es baja (0.20): 4 de cada 5 inspecciones no coincidirán con un accidente inminente. Es un costo aceptado y cuantificado en la matriz (§3.8).
- **Umbral dependiente de los costos.** El umbral óptimo va de 0.0275 a 0.38 según los supuestos (§3.6); debe recalcularse con los costos reales de la empresa.
- **Correlación, no causalidad.** Las simulaciones muestran cómo cambia la predicción, no el efecto real de una intervención.
- **Deriva temporal.** Requiere reentrenamiento trimestral.

### 6.3 Agente

- **Dependencia de un proveedor externo** en el prototipo (mitigada con degradación controlada y la ruta on‑premise).
- **Riesgo residual de alucinación en la redacción** (mitigado mostrando la tabla de la herramienta junto a cada respuesta). Se observó dos veces en las pruebas (§5), sin afectar cifras ni decisiones.
- **Latencia del LLM**: entre 24 y 52 s por pregunta con el modelo actual; un modelo más rápido del catálogo se prueba cambiando `NVIDIA_MODEL`.
- **Sesgo de automatización**: el usuario podría aceptar la recomendación sin criterio propio.

---

## 7. Conclusiones

1. **El problema es de asignación de recursos escasos bajo incertidumbre**, y por eso la métrica correcta es el costo esperado en soles, no la exactitud. Con esa métrica, el umbral por defecto de 0.5 es inadecuado (recall 24.7 %, peor costo que la práctica actual) y el umbral óptimo es 0.0775, que coincide con el punto de equilibrio teórico *C_insp / (eficacia × C_acc)* = 8.3 %.
2. **El modelo supera a la práctica actual**: en el periodo de prueba, que el modelo nunca vio, el costo baja de S/ 316.8 M a S/ 292.3 M (S/ 24.5 M, 7.7 % de ahorro) con 8,972 inspecciones, y se anticipa el doble de accidentes (61.4 % frente a 31.4 %). El resultado se mantiene en las 9 combinaciones de costos y eficacia; lo que cambia con los supuestos es el umbral, no la conclusión.
3. **La regresión logística fue elegida** frente al Random Forest porque están empatados (ROC‑AUC 0.898, costo a 0.16 %) y la logística es interpretable: el supervisor puede justificar cada inspección con contribuciones exactas por variable. Con rendimiento equivalente, la interpretabilidad decide.
4. **La arquitectura separa predicción y conversación**: el modelo ONNX calcula, el LLM explica. Eso hace al sistema auditable, funcional sin conexión y protegido contra cifras inventadas.
5. **El LLM de pesos abiertos permite pasar a on‑premise** sin rediseño, que es la condición para usar datos reales de una empresa minera.
6. **Trabajo futuro:** reentrenar con datos propios de una empresa peruana incluyendo contratistas; incorporar reportes de actos y condiciones subestándar; calibrar la matriz con costos reales; desplegar el LLM on‑premise; medir el impacto con un piloto controlado (unidades priorizadas por el agente vs. por la regla actual).

---

## Referencias

- Mine Safety and Health Administration (MSHA). *Open Government Data — Mine Data Retrieval System*. Departamento de Trabajo de EE. UU.
- Decreto Supremo N.° 024‑2016‑EM. *Reglamento de Seguridad y Salud Ocupacional en Minería* y modificatorias.
- Ley N.° 29783. *Ley de Seguridad y Salud en el Trabajo*.
- Ley N.° 29733. *Ley de Protección de Datos Personales*.
- Documentación de scikit‑learn, skl2onnx y ONNX Runtime Web.
- Documentación de NVIDIA NIM / API Catalog.

## Anexos

- **A.** Notebook de ETL: `databricks/01_etl_spark.py`
- **B.** Notebook de modelos: `databricks/02_modelos.py`
- **C.** Justificación de arquitectura: `docs/arquitectura.md`
- **D.** Pruebas del agente: `pruebas/`
- **E.** Aplicación: https://agente-seguridad-minera.vercel.app (producción, desde la rama `main`) · Repositorio: https://github.com/dii-yeferson/agente-seguridad-minera
