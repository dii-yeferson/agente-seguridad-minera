<!-- portada-inicio -->

TECSUP

Carrera de Big Data y Ciencia de Datos (C28) — 6.º ciclo

Curso: Big Data Analytics Avanzado (C64893) — Periodo 2026-2

**AGENTE DE INTELIGENCIA ARTIFICIAL PARA LA PRIORIZACIÓN DE INSPECCIONES DE SEGURIDAD EN UNIDADES MINERAS**

Informe del proyecto final

Autor: Diego Yeferson Quispe Huamani

Docente: Julio César Quevedo Yomona

Lima – Perú, 2026

<!-- portada-fin -->

# RESUMEN

Las áreas de seguridad de las empresas mineras disponen de menos inspecciones que unidades por supervisar y, en la práctica, suelen asignarlas de forma reactiva, a las unidades donde ya ocurrió un accidente. Frente a ello, el presente proyecto tiene como objetivo construir un agente de inteligencia artificial que ayude al jefe de seguridad a decidir a qué unidades mineras enviar inspecciones el próximo trimestre, minimizando el costo esperado en soles y manteniendo la decisión final en manos de una persona. Con ese objetivo, se trabajó con los datos abiertos de la Mine Safety and Health Administration de EE. UU.: 276 163 registros de accidentes, 2 784 650 registros trimestrales de horas-hombre y 92 144 minas, procesados con PySpark en Databricks hasta obtener una tabla analítica de 490 869 pares mina-trimestre de 19 348 minas entre 2016 y 2026-T3. Seguidamente, se compararon una regresión logística y un Random Forest con partición temporal y con una métrica de negocio basada en una matriz de costos declarada como supuesto (inspección S/ 5 000, accidente con días perdidos S/ 120 000, eficacia de la inspección 50 %), y se ajustó el umbral de decisión minimizando ese costo. Respecto a los resultados, ambos modelos quedaron en empate técnico (ROC-AUC 0,8977 frente a 0,8980; diferencia de costo de 0,16 %) y se eligió la regresión logística por su interpretabilidad. Con umbral 0,0775, en el periodo de prueba 2024–2026-T2 el costo total baja de S/ 316,8 millones con la práctica actual a S/ 292,3 millones, un ahorro de S/ 24,5 millones (7,7 %), y la proporción de accidentes anticipados pasa de 31,4 % a 61,4 %; la conclusión se mantiene en las nueve combinaciones del análisis de sensibilidad. Asimismo, el modelo se exportó a ONNX y se ejecuta en el navegador, y un modelo de lenguaje de pesos abiertos (Mistral Large 4, servido por la API de NVIDIA) orquesta cinco herramientas deterministas dentro de un ciclo ReAct, con aprobación humana antes de cualquier acción y validación de identificadores. Las cinco pruebas documentadas con su traza se aprobaron, aunque el modelo de lenguaje cometió dos errores de redacción que no alteraron cifras ni decisiones. En conclusión, el prototipo demuestra que un agente cuyas cifras provienen exclusivamente de herramientas puede priorizar inspecciones mejor que la regla reactiva, si bien su traslado a una operación peruana exige reentrenar con datos propios y calibrar los costos reales.

**Palabras clave:** seguridad minera, agente de inteligencia artificial, ciclo ReAct, regresión logística, aprendizaje sensible al costo.

# DECLARACIÓN DE USO DE INTELIGENCIA ARTIFICIAL

Los autores declaramos que en el desarrollo de este proyecto se utilizó Claude Code, asistente de programación de Anthropic, como apoyo en la generación del código del proceso de extracción, transformación y carga, de los modelos predictivos, del agente y de la aplicación web, así como en la redacción y revisión de la documentación. Asimismo, declaramos que el agente que forma parte del sistema utiliza un modelo de lenguaje de terceros (Mistral Large 4, servido mediante la API de NVIDIA) para interpretar las preguntas del usuario, elegir herramientas y redactar las respuestas.

No obstante, los autores definimos el problema, el caso de negocio, los criterios de evaluación y las decisiones metodológicas; revisamos y ejecutamos el código; verificamos los resultados reportados contra las salidas de los notebooks y contra las trazas de las pruebas, y elaboramos el presente informe. La responsabilidad por el contenido, los datos y las conclusiones corresponde íntegramente a los autores.

<!-- indice-general -->

<!-- indice-figuras -->

<!-- indice-tablas -->

# 1. INTRODUCCIÓN

La minería es una de las actividades centrales de la economía peruana (Ministerio de Energía y Minas, 2025) y, al mismo tiempo, una de las de mayor exposición al riesgo para los trabajadores. En ese sentido, el Reglamento de Seguridad y Salud Ocupacional en Minería obliga a los titulares mineros a registrar e investigar los incidentes y accidentes, y a ejecutar inspecciones de seguridad como parte de su gestión preventiva (Decreto Supremo N.° 024-2016-EM, 2016), en el marco general de la Ley de Seguridad y Salud en el Trabajo (Ley N.° 29783, 2011).

No obstante, el número de inspecciones que un área de seguridad puede realizar en un trimestre es limitado, y la decisión de a qué unidad enviarlas suele tomarse por rotación, por criterio personal o en reacción a lo ocurrido el periodo anterior. Frente a ello, la presente investigación tiene como objetivo construir un agente de inteligencia artificial que estime, para cada unidad minera, la probabilidad de un accidente con días perdidos en el trimestre siguiente, proponga un plan de inspecciones que minimice el costo esperado y explique cada recomendación en lenguaje natural, sin ejecutar ninguna acción sin la aprobación del supervisor.

Con ese objetivo, se trabajó con datos públicos de la autoridad de seguridad minera de EE. UU., procesados con herramientas de big data; se compararon dos modelos predictivos con una métrica de negocio expresada en soles; y se construyó una aplicación web en la que un modelo de lenguaje orquesta herramientas deterministas dentro de un ciclo ReAct. Adicionalmente, se documentaron cinco pruebas del agente con su traza completa, según la composición que exige el manual del curso.

Por último, el presente informe se estructura en once secciones. En primer lugar, la sección 1 presenta esta introducción. Seguidamente, la sección 2 describe el caso: el problema de negocio, el usuario, la pregunta y la práctica actual. La sección 3 explica el origen de los datos y su procesamiento con Spark, y la sección 4 desarrolla la comparación de los dos modelos, la métrica de costo, el ajuste del umbral y el criterio de elección. Por otro lado, la sección 5 expone la arquitectura del agente con su diagrama, el ciclo ReAct, las herramientas y las salvaguardas, y la sección 6 reporta las cinco pruebas con sus trazas. Finalmente, la sección 7 reúne las decisiones tomadas, la sección 8 las limitaciones, la sección 9 las conclusiones, la sección 10 las referencias bibliográficas y la sección 11 los anexos.

# 2. EL CASO

## 2.1. Contexto y problema de negocio

En primer lugar, el problema que se aborda es de asignación de un recurso escaso bajo incertidumbre. Un corporativo minero supervisa varias unidades y su área de seguridad dispone de un número fijo de inspecciones por trimestre. Cada inspección tiene un costo (personal, traslado, viáticos e informe) y cada accidente con días perdidos genera costos mucho mayores: atención médica, días de trabajo perdidos, investigación, posible paralización de labores y sanciones.

En ese sentido, enviar una inspección a una unidad que no la necesitaba consume presupuesto, mientras que no enviarla a una unidad que tendrá un accidente deja pasar la oportunidad de prevenirlo. Ambos errores tienen costos distintos, y la decisión correcta es la que minimiza su suma esperada, no la que maximiza el número de aciertos.

## 2.2. Usuario del agente

El usuario es el jefe de seguridad o supervisor de seguridad y salud ocupacional del corporativo. Se trata de una persona que conoce la operación, pero que no es analista de datos: necesita una respuesta en lenguaje natural, con razones verificables, y no un modelo estadístico. Asimismo, es quien responde ante su jefatura y ante la autoridad fiscalizadora por la decisión de inspeccionar una unidad y no otra, por lo que la decisión final debe quedar en sus manos.

## 2.3. Pregunta de negocio

La pregunta de negocio que guía el proyecto es la siguiente: **¿a qué unidades mineras conviene enviar inspección el próximo trimestre para minimizar el costo total de inspecciones y de accidentes con días perdidos?** Para responderla, el sistema estima la probabilidad de que cada unidad registre al menos un accidente con días perdidos en el trimestre siguiente y la compara con un umbral derivado de los costos.

## 2.4. Práctica actual y su costo

La práctica de referencia es reactiva: se inspecciona la unidad donde hubo un accidente con días perdidos el trimestre anterior. Esta regla tiene dos defectos. Por un lado, llega tarde, porque actúa después del evento; por otro lado, ignora señales tempranas como la tendencia de la tasa de lesiones, el tamaño de la operación o el historial de largo plazo.

Cabe precisar que esta regla no se observó en una empresa concreta: es una representación simplificada de la práctica reactiva, que se usa como línea base porque puede evaluarse con los mismos datos que el modelo. Respecto a su costo, en el periodo de prueba (2024–2026-T2) la regla habría enviado 3 169 inspecciones, habría anticipado el 31,4 % de los accidentes y habría tenido un costo total de S/ 316 805 000 con la matriz de costos de la sección 4.2.

## 2.5. Alternativas de caso evaluadas y criterio de selección

Antes de elegir el caso se definieron cuatro criterios: que el ciclo del agente fuera natural y que la aprobación humana correspondiera a una decisión real del usuario; que los datos permitieran trabajo genuino de big data y no un archivo ya limpio; que la métrica de negocio fuera cuantificable en dinero; y que el tema fuera distinto al de los demás grupos. La Tabla 1 resume los casos evaluados y el motivo de su descarte.

**Tabla 1.** *Casos alternativos evaluados y motivo de descarte*

| Caso evaluado | Motivo del descarte |
|---|---|
| Mantenimiento predictivo de equipos | Es el ejemplo del enunciado; alto riesgo de coincidir con otros grupos |
| Calidad en planta concentradora (flotación) | El conjunto de datos público más conocido ya se había usado en clase |
| Gases y ventilación en mina subterránea | Habría requerido datos sintéticos que no podían generarse de forma defendible en el plazo |
| Despacho de flota de acarreo | Requería una simulación costosa en tiempo |
| Agua, efluentes y relaves | Viable, pero con menor volumen de datos reales disponibles |

*Nota.* Elaboración propia.

Frente a ello, se eligió la priorización de inspecciones de seguridad, porque el ciclo consultar, predecir, proponer y aprobar coincide con la decisión que el jefe de seguridad toma cada trimestre, y porque existe una fuente pública de datos crudos con el detalle necesario.

# 3. LOS DATOS

## 3.1. Origen y justificación de la fuente

Los datos provienen del portal de datos abiertos de la Mine Safety and Health Administration [MSHA], agencia del Departamento de Trabajo de EE. UU. (MSHA, s. f.). El portal publica, desde el año 2000, datos de minas, accidentes, lesiones, producción, inspecciones y violaciones de todas las minas bajo su jurisdicción.

En ese sentido, la fuente se eligió por tres razones. En primer lugar, es la única fuente abierta con accidentes y horas-hombre a nivel de mina y trimestre, que son necesarios para calcular tasas comparables; no existe un equivalente público peruano con ese nivel de detalle. En segundo lugar, se trata de varias tablas relacionables y no de un archivo plano, lo que justifica el uso de Spark con cruces reales. En tercer lugar, los archivos vienen crudos, lo que obliga a una limpieza y un tipado genuinos. No obstante, los datos son de EE. UU., y esa limitación se reconoce de frente en la sección 8: el método se traslada al contexto peruano, pero los coeficientes no.

Los archivos comprimidos se cargaron a un volumen de Databricks, como se observa en la Figura 1.

**Figura 1.** *Archivos comprimidos de MSHA cargados en el volumen de Databricks*

![](capturas/databricks_volumen_zip.png)

*Nota.* Captura del volumen `/Volumes/workspace/default/msha_raw` en Databricks Free Edition.

## 3.2. Descripción de los archivos y sus variables

De los conjuntos de datos disponibles se utilizaron tres, descritos en la Tabla 2. Los archivos usan la barra vertical como delimitador, traen cabecera, están codificados en ISO-8859-1 y contienen campos narrativos con saltos de línea internos.

**Tabla 2.** *Archivos de MSHA utilizados en el proyecto*

| Archivo | Contenido | Tamaño descomprimido | Uso en el proyecto |
|----------|---------------|-------|---------|
| `Accidents.txt` | Un registro por accidente: mina, fecha, grado de lesión, días perdidos, contratista | 229,6 MB | Numerador de las tasas y etiqueta |
| `MinesProdQuarterly.txt` | Horas trabajadas y empleados promedio por mina, subunidad y trimestre | 264,0 MB | Denominador de exposición |
| `Mines.txt` | Atributos de la mina: tipo, carbón o metálica, mineral, estado, ubicación | 39,5 MB | Variables descriptivas |

*Nota.* Elaboración propia con datos de MSHA (s. f.).

A partir de esos archivos se construyeron las diez variables del modelo que presenta la Tabla 3. Las ocho continuas se transforman con log(1 + x) para corregir su fuerte asimetría, y la misma transformación se aplica en el navegador antes de llamar al modelo.

**Tabla 3.** *Variables del modelo predictivo*

| Variable | Descripción |
|---|---|
| `horas_trabajadas` | Horas-hombre del trimestre |
| `empleados_prom` | Empleados promedio del trimestre |
| `tasa_lesiones` | Lesiones registrables × 200 000 / horas-hombre, trimestre *t* |
| `tasa_lesiones_4t` | La misma tasa en los últimos 4 trimestres |
| `tasa_lesiones_12t` | La misma tasa en los últimos 12 trimestres |
| `accidentes_dp_4t` | Accidentes con días perdidos en los últimos 4 trimestres |
| `tasa_dp_4t` | Tasa de accidentes con días perdidos en los últimos 4 trimestres |
| `dias_perdidos_4t` | Días perdidos acumulados en los últimos 4 trimestres |
| `es_subterranea` | 1 si la mina es subterránea |
| `es_carbon` | 1 si la mina es de carbón |

*Nota.* Elaboración propia.

## 3.3. Procesamiento con herramientas de big data

El procesamiento se realizó íntegramente en la nube, en Databricks Free Edition con cómputo *serverless*, mediante el notebook `databricks/01_etl_spark.py` y Apache Spark (Zaharia et al., 2016). Seguidamente se describen sus etapas.

En primer lugar, la **lectura** se hizo con el lector de Spark configurado con `sep="|"`, cabecera, respeto de comillas y modo multilínea, leyendo todas las columnas como texto. Seguidamente, el **tipado** se hizo de forma explícita, columna por columna, en lugar de inferir tipos. En cuanto a la **limpieza**, se normalizaron los valores nulos (cadenas vacías y "?"), se validaron años y trimestres, se exigieron horas y días perdidos no negativos y se descartaron las filas desplazadas por comillas mal cerradas, controladas porque el indicador de carbón o metálica debía ser C o M.

Por otro lado, la **agregación** se realizó a grano mina-trimestre: los accidentes se contaron por tipo y las horas y empleados se sumaron por mina. A continuación, los **cruces** unieron las tres tablas por `MINE_ID` y trimestre. Las variables de historial se calcularon con **funciones de ventana** de 4 y 12 trimestres sobre un índice de trimestre, de modo que los periodos de inactividad no se confundan con trimestres consecutivos, y la etiqueta se obtuvo con un desplazamiento hacia el trimestre siguiente. Finalmente, cada etapa registró su **conteo** de filas en `conteos_etl.json`, y la tabla resultante se escribió en Parquet con compresión zstd.

Adicionalmente, el último trimestre completo se detecta de forma automática: un trimestre se considera completo si reporta al menos el 90 % de las minas activas del promedio de los cuatro anteriores, porque el trimestre más reciente suele llegar incompleto por reportes tardíos.

## 3.4. Decisiones metodológicas

Las cuatro decisiones siguientes se tomaron antes de escribir el proceso de transformación, porque cada una cambia el resultado del modelo.

### 3.4.1. Filtro de actividad por horas-hombre

La tabla de minas incluye el campo `CURRENT_MINE_STATUS`, pero ese campo refleja el estado actual y no el del trimestre que se evalúa. Filtrar por "Active" habría eliminado toda mina que operó en años anteriores y cerró después, lo que introduce sesgo de supervivencia, agravado porque el cierre puede estar correlacionado con la accidentabilidad. Frente a ello, se consideró activa una mina en un trimestre si reportó horas trabajadas mayores que cero. Como evidencia del impacto, en el último trimestre completo hay 11 491 unidades con horas reportadas, pero solo 6 465 figuran hoy como "Active": el filtro por estado actual habría descartado el 44 % de las unidades que sí operaron.

### 3.4.2. Exclusión de accidentes de contratistas

El denominador de exposición lo reportan los operadores; las horas de los contratistas se publican en un archivo distinto que no se utilizó. Incluir los accidentes de contratistas en el numerador con solo las horas del operador en el denominador inflaría la tasa de forma desigual, porque las minas que tercerizan más se verían peores por una razón ajena a su exposición. Por ello, se excluyeron los registros con contratista informado: 28 841 de 276 163, es decir, el 10,4 %. Esta exclusión se reporta como limitación en la sección 8.

### 3.4.3. Métrica de exposición: tasa por 200 000 horas-hombre

Se utilizó la tasa de incidencia estándar, que expresa los casos por cada 200 000 horas trabajadas, equivalentes a 100 trabajadores a tiempo completo durante un año de 40 horas semanales y 50 semanas (U.S. Bureau of Labor Statistics, s. f.):

$$\text{tasa} = \frac{\text{lesiones registrables}}{\text{horas-hombre}} \times 200\,000$$

No se usó el conteo crudo de accidentes, porque una mina de 500 trabajadores con 10 accidentes no es más peligrosa que una de 20 con 3. Tampoco se usó la producción como denominador, porque las minas metálicas y no metálicas no están obligadas a reportarla y esa columna viene vacía para buena parte del universo.

### 3.4.4. Construcción de la etiqueta y partición temporal

Para cada par mina-trimestre, las variables se construyen con información disponible hasta el trimestre *t*, y la etiqueta indica si la mina tuvo al menos un accidente con días perdidos o fatal en el trimestre *t + 1*. Se incluyen las fatalidades porque no registran días perdidos y, sin embargo, son el peor caso.

En ese sentido, la partición es temporal y no aleatoria, como muestra la Tabla 4. Una partición aleatoria sobre datos de panel mezclaría trimestres futuros en el entrenamiento y sobreestimaría el desempeño; la partición temporal, en cambio, simula el uso real: entrenar con el pasado y predecir el futuro.

**Tabla 4.** *Partición temporal de la tabla analítica*

| Conjunto | Periodo | Uso | Filas | Tasa de positivos |
|---|---|---|---|---|
| Entrenamiento | 2016–2021 | Ajustar los modelos | 276 389 | 3,20 % |
| Validación | 2022–2023 | Elegir el umbral | 90 184 | 3,01 % |
| Prueba | 2024–2026-T2 | Solo reportar resultados | 112 805 | 2,64 % |

*Nota.* Elaboración propia. El periodo de prueba termina en 2026-T2 porque las filas de 2026-T3 aún no tienen etiqueta: son las que el agente puntúa.

## 3.5. Conteos de registros por etapa

La Tabla 5 resume los conteos registrados por el notebook en sus etapas principales; el detalle completo se presenta en el Anexo A.

**Tabla 5.** *Conteos de registros en las etapas principales del procesamiento*

| Etapa | Registros |
|---|---|
| Accidentes, filas crudas | 276 163 |
| Accidentes de contratistas excluidos | 28 841 |
| Accidentes del operador | 247 322 |
| Producción trimestral, filas crudas | 2 784 650 |
| Minas, filas crudas | 92 144 |
| Pares mina-trimestre activos (horas > 0), todo el histórico | 1 303 124 |
| Tabla analítica (2016 al último trimestre completo) | 490 869 |
| Filas con etiqueta | 479 378 |
| Filas con etiqueta positiva | 14 533 |

*Nota.* Elaboración propia a partir de `conteos_etl.json`, generado por el notebook `01_etl_spark.py`.

## 3.6. La tabla analítica resultante

La tabla analítica, denominada tabla oro (`gold.parquet`), contiene 490 869 pares mina-trimestre de 19 348 minas distintas, desde 2016 hasta 2026-T3, con una tasa de positivos de 3,03 %. El archivo ocupa alrededor de 4 MB con compresión zstd, lo que permite servirlo a la aplicación y consultarlo directamente en el navegador. Asimismo, el último trimestre completo contiene las 11 491 unidades activas que el agente puntúa para predecir el trimestre 2026-T4.

# 4. EL MODELO ELEGIDO

Los dos modelos se entrenaron y compararon en el notebook `databricks/02_modelos.py` con scikit-learn (Pedregosa et al., 2011): una regresión logística con estandarización de variables y un Random Forest (Breiman, 2001) de 100 árboles, profundidad máxima 8 y un mínimo de 50 muestras por hoja.

## 4.1. Tratamiento del desbalance de clases

Solo el 3,03 % de los pares mina-trimestre son positivos. Un modelo que nunca predijera accidentes tendría una exactitud cercana al 97 % y no serviría para nada; por ello, la exactitud no se usa como criterio en ningún punto del proyecto. En su lugar, se reportan ROC-AUC, PR-AUC, precisión, recall y, como criterio de decisión, el costo en soles. La PR-AUC es la métrica de ranking más informativa cuando los positivos son escasos (Saito y Rehmsmeier, 2015).

Adicionalmente, ambos modelos se entrenaron con `class_weight="balanced"`, para que el evento raro pese lo mismo que el frecuente. No obstante, ese reponderado infla las probabilidades: una mina con 3 % de riesgo real podía mostrarse con 40 %, lo que habría inflado también el ahorro esperado del plan. Frente a ello, las probabilidades se corrigieron al prior real de entrenamiento, π = 0,0320, con la corrección estándar para muestras reponderadas (King y Zeng, 2001):

$$p = \frac{p_w \, \pi}{p_w \, \pi + (1 - p_w)(1 - \pi)}$$

Es una transformación monótona: no cambia el ranking ni el AUC, pero hace que la probabilidad que ve el supervisor sea creíble. El barrido de umbrales, el umbral guardado, el tablero y las herramientas del agente operan en esta misma escala corregida.

## 4.2. Métrica de negocio y matriz de costos

El éxito del modelo se mide con el costo total esperado de la decisión de inspeccionar, según la matriz de la Tabla 6. Los tres valores que la sustentan son **supuestos** y no datos con fuente: S/ 5 000 por inspección (dos inspectores durante dos días, viáticos, traslado e informe), S/ 120 000 por accidente con días perdidos (atención, días perdidos, investigación, paralización parcial y posible sanción) y una eficacia de la inspección de 50 %, entendida como la fracción de accidentes que una inspección a tiempo evita. Precisamente por ser supuestos, se acompañan del análisis de sensibilidad de la sección 4.5.

**Tabla 6.** *Matriz de costos por par mina-trimestre*

| Resultado | Situación | Costo |
|---|---|---|
| Verdadero positivo | Se inspecciona y habría accidente | 5 000 + (1 − 0,5) × 120 000 = S/ 65 000 |
| Falso positivo | Se inspecciona y no había accidente | S/ 5 000 |
| Falso negativo | No se inspecciona y ocurre el accidente | S/ 120 000 |
| Verdadero negativo | No se inspecciona y no ocurre | S/ 0 |

*Nota.* Elaboración propia. Los costos y la eficacia son supuestos declarados.

## 4.3. Ajuste del umbral de decisión

Para cada modelo se recorrieron umbrales de 0 a 1 sobre el conjunto de validación, con paso de 0,0025 hasta 0,20, donde cae el óptimo por el desbalance, y de 0,01 a partir de ese punto, y se eligió el que minimiza el costo total. La Figura 2 muestra la curva resultante: el mínimo de la regresión logística está en 0,0775 y el del Random Forest en 0,0700, ambos muy cerca del equilibrio teórico de la sección 4.4.

**Figura 2.** *Costo total en validación según el umbral de decisión*

![](figuras/fig_costo_umbral.png)

*Nota.* Elaboración propia a partir de `metricas.json`.

En ese sentido, la Tabla 7 demuestra que ajustar el umbral no es un adorno. Con el umbral por defecto de 0,5, la regresión logística solo anticipa el 24,7 % de los accidentes y su costo, S/ 318 505 000, resulta peor que el de la práctica actual. Con el umbral de costo, el mismo modelo anticipa el 61,4 % y cuesta S/ 26,2 millones menos.

**Tabla 7.** *Regresión logística en prueba con umbral 0,5 y con umbral óptimo*

| Métrica | Umbral 0,5 | Umbral 0,0775 |
|---|---|---|
| Precisión | 0,6496 | 0,2035 |
| Recall | 0,2474 | 0,6138 |
| Verdaderos positivos / falsos positivos / falsos negativos | 736 / 397 / 2 239 | 1 826 / 7 146 / 1 149 |
| Inspecciones | 1 133 | 8 972 |
| Costo total | S/ 318 505 000 | S/ 292 300 000 |

*Nota.* Elaboración propia a partir de `metricas.json`.

## 4.4. Validación teórica del umbral

Inspeccionar una mina con probabilidad *p* cuesta S/ 5 000 seguros y evita, en valor esperado, *p* × 0,5 × S/ 120 000. Por lo tanto, conviene inspeccionar cuando ese valor supera el costo de la inspección, es decir, cuando la probabilidad supera el umbral de equilibrio (Elkan, 2001):

$$p > \frac{C_{\text{inspección}}}{\text{eficacia} \times C_{\text{accidente}}} = \frac{5\,000}{0{,}5 \times 120\,000} = 0{,}0833$$

Respecto a los resultados, el umbral elegido empíricamente, 0,0775, cae prácticamente sobre el teórico, 0,0833. Esta coincidencia indica que el umbral no es arbitrario y que las probabilidades corregidas al prior están razonablemente calibradas.

## 4.5. Análisis de sensibilidad

Como los costos son supuestos, se repitió la selección del umbral para nueve combinaciones: razón entre el costo del accidente y el de la inspección de 10:1, 24:1 (caso base) y 50:1, y eficacia de la inspección de 30 %, 50 % y 70 %. El umbral de cada escenario se elige en validación y el costo se mide en prueba; la tabla completa se presenta en el Anexo B.

En primer lugar, la conclusión es robusta: en las nueve combinaciones el modelo cuesta menos que la práctica actual, con ahorros entre 3,1 % y 26,7 %, y muchísimo menos que inspeccionar todas las unidades. En segundo lugar, el umbral óptimo sí cambia con los supuestos, desde 0,0275 hasta 0,38, y en cada caso sigue de cerca a la fórmula teórica (por ejemplo, 0,38 frente a 0,33 teórico, y 0,0275 frente a 0,029). En consecuencia, con los costos reales de una empresa el umbral debe recalcularse, pero el modelo no necesita reentrenarse. Por último, el modelo con menor costo se alterna entre la regresión logística (seis escenarios) y el Random Forest (tres), y la diferencia entre ambos nunca supera el 0,3 %.

## 4.6. Comparación de los dos modelos

La Tabla 8 compara los dos modelos en el conjunto de prueba, con el umbral óptimo de cada uno elegido en validación, y la Tabla 9 presenta los mismos indicadores en validación.

**Tabla 8.** *Comparación de los dos modelos en el conjunto de prueba*

| Métrica | Regresión logística | Random Forest |
|---|---|---|
| Umbral óptimo | 0,0775 | 0,0700 |
| ROC-AUC | 0,8977 | 0,8980 |
| PR-AUC | 0,4037 | 0,3999 |
| Precisión | 0,2035 | 0,2009 |
| Recall | 0,6138 | 0,6239 |
| F1 | 0,3057 | 0,3039 |
| Inspecciones recomendadas | 8 972 | 9 238 |
| Costo total | S/ 292 300 000 | S/ 291 830 000 |

*Nota.* Periodo de prueba 2024–2026-T2, 112 805 pares mina-trimestre. Elaboración propia a partir de `metricas.json`.

**Tabla 9.** *Comparación de los dos modelos en el conjunto de validación*

| Métrica | Regresión logística | Random Forest |
|---|---|---|
| ROC-AUC | 0,8973 | 0,8976 |
| PR-AUC | 0,4152 | 0,4141 |
| Precisión | 0,2285 | 0,2278 |
| Recall | 0,6282 | 0,6345 |
| Inspecciones | 7 453 | 7 549 |
| Costo total | S/ 260 405 000 | S/ 259 865 000 |

*Nota.* Periodo de validación 2022–2023, 90 184 pares mina-trimestre. Elaboración propia a partir de `metricas.json`.

Respecto a los resultados, los dos modelos están empatados. La diferencia de ROC-AUC en prueba es de 0,0003; la PR-AUC favorece levemente a la regresión logística; y la diferencia de costo es de S/ 470 000 sobre S/ 292 millones, es decir, 0,16 % (0,21 % en validación), una magnitud que se invertiría si apenas una decena de los 112 805 pares mina-trimestre se clasificara de otro modo. Adicionalmente, el desempeño en prueba es casi igual al de validación, por lo que no hay señales de sobreajuste al periodo usado para elegir el umbral. Como referencia, la PR-AUC de un clasificador al azar es la tasa de positivos, 0,026: ambos modelos la multiplican por alrededor de quince.

## 4.7. Criterio de elección

Con un rendimiento equivalente, el desempate se resolvió con un criterio de negocio: la interpretabilidad. En seguridad minera, el supervisor tiene que justificar ante su jefatura y, si ocurre un accidente, ante el fiscalizador por qué envió una inspección a una unidad y no a otra. La regresión logística lo permite de forma directa, porque la predicción es una suma de contribuciones y cada coeficiente indica en qué dirección y cuánto empuja cada variable, igual para todas las minas. Por el contrario, un Random Forest de 100 árboles solo admite explicaciones aproximadas, que pueden cambiar de una mina a otra y que un jefe de seguridad no puede verificar.

En consecuencia, se eligió la **regresión logística con umbral 0,0775**, y el Random Forest queda como modelo comparado. La Figura 3 muestra sus coeficientes estandarizados; los valores exactos se presentan en el Anexo C.

**Figura 3.** *Coeficientes estandarizados de la regresión logística*

![](figuras/fig_coeficientes.png)

*Nota.* Elaboración propia a partir de `metricas.json`.

En cuanto a su lectura, el tamaño de la operación domina la predicción: horas-hombre (+1,015) y empleados (+0,450). Es esperable, porque la etiqueta es "al menos un accidente en el trimestre" y esa probabilidad crece con la exposición. A igual tamaño, el historial de largo plazo aporta la señal propia de la mina: la tasa de lesiones de 12 trimestres (+0,381) y los accidentes con días perdidos de 4 trimestres (+0,223); las minas de carbón tienen más riesgo a igualdad de lo demás (+0,146). No obstante, los coeficientes pequeños o negativos (días perdidos de 4 trimestres, −0,059; tasa de 4 trimestres, −0,033) no significan que esas variables protejan: están correlacionadas con las de largo plazo, que ya recogen su información, y no deben leerse una por una.

Por otro lado, la herramienta `explicar_prediccion` aprovecha esta estructura: descompone la predicción de cada mina en contribuciones exactas frente a la mina mediana del sector, que tiene 2 279 horas-hombre, 5 empleados y ningún accidente en su historial.

## 4.8. Comparación con la práctica actual

La Figura 4 y la Tabla 10 comparan, en el periodo de prueba, el modelo elegido con las estrategias de referencia.

**Figura 4.** *Costo total por estrategia en el periodo de prueba*

![](figuras/fig_estrategias.png)

*Nota.* Elaboración propia a partir de `metricas.json`.

**Tabla 10.** *Comparación del modelo con las estrategias de referencia en el periodo de prueba*

| Estrategia | Inspecciones | Recall | Costo total | Diferencia frente a la práctica actual |
|----------|----|---|-----|------|
| No inspeccionar ninguna | 0 | 0 % | S/ 357 000 000 | +S/ 40 195 000 |
| Inspeccionar todas | 112 805 | 100 % | S/ 742 525 000 | +S/ 425 720 000 |
| Práctica actual (accidente el trimestre anterior) | 3 169 | 31,4 % | S/ 316 805 000 | — |
| Regresión logística, umbral 0,0775 | 8 972 | 61,4 % | S/ 292 300 000 | −S/ 24 505 000 (−7,7 %) |

*Nota.* Elaboración propia a partir de `metricas.json`.

Respecto a los resultados, el modelo anticipa 1 826 accidentes frente a 934 de la práctica actual, casi el doble. Para ello utiliza 5 803 inspecciones adicionales, que cuestan S/ 29,0 millones y evitan en valor esperado 892 accidentes × 0,5 × S/ 120 000 = S/ 53,5 millones; la diferencia neta es el ahorro de S/ 24,5 millones.

No obstante, cabe una objeción: con una precisión de 0,20, cuatro de cada cinco inspecciones van a unidades que no iban a tener un accidente. La respuesta es que los dos errores no cuestan lo mismo. Con esa precisión, cada accidente anticipado requiere cinco inspecciones, que cuestan S/ 25 000, y evita en valor esperado S/ 60 000. Asimismo, la tasa de positivos en prueba es 2,64 %: una inspección al azar acierta una de cada 38 veces, mientras que el modelo acierta una de cada cinco, 7,7 veces mejor. Por último, subir la precisión sale más caro, como se mostró en la Tabla 7.

## 4.9. Exportación y verificación

Finalmente, la regresión logística se exportó a ONNX (ONNX, s. f.) con `skl2onnx` y opset 15, para ejecutarla en el navegador con ONNX Runtime Web. Se verificó que reproduce a scikit-learn: la diferencia máxima de probabilidad en el conjunto de prueba fue de 2,2 × 10⁻⁷ en Databricks. Adicionalmente, se exportaron cinco casos de verificación que la aplicación recalcula al cargar; en el navegador la diferencia máxima frente a scikit-learn es de 4,8 × 10⁻⁷. La Figura 5 muestra los artefactos generados en el volumen de salida.

**Figura 5.** *Artefactos generados por los notebooks en el volumen de salida de Databricks*

![](capturas/databricks_salida_artefactos.png)

*Nota.* Captura de `msha_raw/salida`: `conteos_etl.json`, `gold.parquet`, `metricas.json` y `modelo.onnx`, que se copian a `public/data/` en el repositorio.

# 5. ARQUITECTURA DEL AGENTE

## 5.1. Diagrama de la arquitectura

La Figura 6 presenta la arquitectura del sistema. Se organiza en tres capas: el procesamiento y el entrenamiento en Databricks; el repositorio en GitHub, que guarda el código y los artefactos; y la aplicación en Vercel, construida con Next.js y TypeScript. Dentro de la aplicación, la consulta SQL (DuckDB-WASM) y el modelo (ONNX Runtime Web) se ejecutan en el navegador, y la única función de servidor es `/api/llm`, que guarda la clave de la API y reenvía la conversación al modelo de lenguaje.

**Figura 6.** *Arquitectura del agente: capas, ubicación de cada componente y ciclo ReAct*

![](figuras/fig_arquitectura.png)

*Nota.* Elaboración propia.

En ese sentido, el principio de diseño es que **el modelo predictivo calcula y el modelo de lenguaje orquesta y explica**. Toda cifra que aparece en una respuesta proviene de una herramienta determinista; si el modelo de lenguaje se equivoca, se equivoca en la redacción, no en la probabilidad ni en la decisión.

## 5.2. El ciclo ReAct

El agente funciona como un ciclo ReAct, que alterna razonamiento y acción (Yao et al., 2023). En cada iteración, el modelo de lenguaje recibe la pregunta, el historial de la conversación y la descripción de las cinco herramientas; decide qué herramienta usar y con qué argumentos; el navegador la ejecuta y devuelve el resultado como observación; y el modelo, con esa observación, decide si necesita otra herramienta o si ya puede responder. El ciclo se repite hasta que el modelo responde sin pedir herramientas, con un máximo de ocho iteraciones por pregunta.

Cabe precisar que la implementación usa la llamada a funciones (*function calling*) del modelo, en lugar de pedirle que escriba sus pensamientos y acciones como texto. El razonamiento ocurre dentro del modelo y la acción se expresa como una llamada estructurada con argumentos en JSON, lo que facilita validarla antes de ejecutarla. Asimismo, el ciclo tiene un punto de parada explícito: cuando el modelo llama a `proponer_plan_inspeccion`, el bucle se detiene y la decisión pasa al supervisor (sección 5.4.1). El ciclo está implementado en `lib/agent.ts` y las herramientas en `lib/tools.ts`.

## 5.3. Las herramientas del agente

El manual exige al menos tres herramientas: consultar datos, predecir y actuar. Se implementaron cinco, porque las dos adicionales reutilizan lógica existente y no agregan infraestructura. La Tabla 11 las describe.

**Tabla 11.** *Herramientas del agente*

| Herramienta | Función según el manual | Implementación | Qué devuelve |
|-------------|-----|------|-------|
| `consultar_datos` | Consultar datos | SQL en DuckDB-WASM sobre `gold.parquet` | Filas y agregados del historial |
| `predecir` | Predecir | ONNX Runtime Web | Probabilidad corregida, umbral, clasificación y posición en el ranking |
| `explicar_prediccion` | Predecir (explicación) | Coeficientes × valores, frente a la mina mediana | Contribución exacta de cada variable, en puntos porcentuales |
| `simular_escenario` | Predecir (escenario) | `predecir` con variables modificadas | Probabilidad actual y del escenario hipotético |
| `proponer_plan_inspeccion` | Actuar | Ranking de unidades sobre el umbral; detiene el ciclo | Plan priorizado con costos, pendiente de aprobación |

*Nota.* Elaboración propia. DuckDB-WASM es la versión para navegador de DuckDB (Raasveldt y Mühleisen, 2019).

La Figura 7 muestra la aplicación desplegada, con el resumen del trimestre y el agente en la columna derecha. En el trimestre actual, 842 de las 11 491 unidades activas superan el umbral de 7,75 %.

**Figura 7.** *Vista de resumen de la aplicación desplegada, con el agente en la columna derecha*

![](capturas/app_resumen.png)

*Nota.* Captura de la aplicación (versión final de la interfaz).

## 5.4. Salvaguardas

### 5.4.1. Aprobación humana antes de cualquier acción

La única herramienta que actúa, `proponer_plan_inspeccion`, no ejecuta nada: devuelve un plan en estado `PENDIENTE_APROBACION` y el ciclo ReAct se detiene. La interfaz muestra una tarjeta con las unidades, el costo de las inspecciones, el costo evitado esperado y el beneficio neto, junto con los botones Aprobar y Rechazar y un campo de comentario. Solo después del clic del supervisor la decisión se registra en el log de auditoría (fecha, plan, unidades, costos, decisión, comentario y usuario), y el agente recibe la decisión para confirmarla. De este modo se cumple la aprobación humana antes de cualquier acción, como se observa en la Figura 8, tomada de la prueba 4.

**Figura 8.** *Tarjeta del plan aprobado por el supervisor y confirmación del agente en la prueba 4*

![](../pruebas/capturas/04_plan_aprobado.png)

*Nota.* Captura de la prueba 4 sobre el despliegue de vista previa, el 5 de diciembre de 2026. Corresponde a la versión de la interfaz vigente durante las pruebas, anterior al rediseño de la Figura 7.

Adicionalmente, el prompt de sistema refuerza la regla: indica que el plan queda pendiente y que el agente nunca debe decir que se ejecutó o registró.

### 5.4.2. Validación de identificadores

Para que el agente no invente datos, cada herramienta valida los argumentos que envía el modelo de lenguaje antes de ejecutarse. En primer lugar, todo `mine_id` debe tener hasta siete dígitos, existir en la tabla oro y haber reportado horas en el trimestre actual; si no existe, la herramienta devuelve un error explícito, como "La mina 9999999 no existe en la tabla oro. Verifica el Mine ID.", y el modelo debe explicarlo sin adivinar. En segundo lugar, `consultar_datos` solo admite una sentencia `SELECT` o `WITH`, solo sobre la tabla `gold`, sin funciones de lectura de archivos y con DuckDB configurado sin acceso externo. En tercer lugar, `simular_escenario` solo acepta variables conocidas, valores no negativos, binarias en 0 o 1, un tope de tres veces el máximo observado y coherencia física entre horas y trabajadores. Por último, `proponer_plan_inspeccion` exige entre 1 y 50 inspecciones, códigos de estado válidos y verifica cada `mine_id` de una lista.

Cada herramienta devuelve, junto con su resultado, la lista de validaciones superadas o el error de validación, y todo queda en la traza de la pregunta.

## 5.5. Justificación del LLM elegido

Los criterios para elegir el modelo de lenguaje fueron, en orden de peso: que exista una ruta para operar dentro de la red de la empresa, que la llamada a funciones sea confiable, la calidad en español técnico, el costo del piloto y la latencia. La Tabla 12 resume las alternativas evaluadas.

**Tabla 12.** *Alternativas de modelo de lenguaje evaluadas*

| Alternativa | Operación local | Llamada a funciones | Costo del piloto | Veredicto |
|---|---|---|---|---|
| Modelo de pesos abiertos vía API de NVIDIA | Sí: el mismo modelo puede desplegarse en un servidor propio | Sí, interfaz compatible con OpenAI | Créditos gratuitos de desarrollo | Elegido |
| API propietaria de frontera | No: los datos siempre salen a un tercero | Excelente | Pago por token | Descartado por confidencialidad y dependencia |
| Modelo pequeño local (7–8 mil millones de parámetros) | Sí | Irregular | Cero | Plan de contingencia |
| Sin modelo de lenguaje | Sí | — | Cero | No cumple la necesidad de un usuario no técnico |

*Nota.* Elaboración propia.

En consecuencia, se eligió `mistralai/mistral-large-4-1t-a52b` (Mistral Large 4), servido por el catálogo de API de NVIDIA (NVIDIA, s. f.), con temperatura 0,2 y un máximo de 4 096 tokens de salida. El modelo se define en la variable de entorno `NVIDIA_MODEL`, por lo que puede reemplazarse sin tocar el código; esa decisión resultó determinante cuando el modelo original fue retirado (sección 7.4).

Por otro lado, el prompt de sistema contiene seis reglas: toda cifra sale de una herramienta y nunca se inventan datos, minas ni probabilidades; las preguntas sobre el historial se resuelven con `consultar_datos`, calculando tasas agregadas y no promedios de tasas; el riesgo futuro se obtiene con `predecir`, la explicación con `explicar_prediccion` y los escenarios con `simular_escenario`; el plan queda pendiente y nunca se dice que se ejecutó; ante un error de validación se explica sin adivinar el dato; y se responde en español, breve y claro.

## 5.6. Justificación del enfoque: prompting y herramientas, no RAG ni fine-tuning

El conocimiento que necesita el agente es numérico, tabular y cambia cada trimestre: se consulta, no se memoriza. En ese sentido, se descartó el ajuste fino (*fine-tuning*) por cinco razones: no existe un corpus de pares pregunta-respuesta del dominio; un modelo ajustado quedaría desactualizado con cada carga de datos; el ajuste no elimina la invención de cifras, que es el riesgo crítico, y puede hacerla más convincente; incrustaría datos sensibles en los pesos; y la predicción ya la resuelve mejor un modelo tabular.

Asimismo, se descartó la generación aumentada por recuperación (RAG) con base vectorial, porque el conocimiento no estructurado del sistema (glosario, metodología y supuestos) ocupa pocas páginas y cabe completo en el prompt de sistema. Una base vectorial añadiría infraestructura, latencia y un punto de fallo, el de recuperar el fragmento equivocado, sin beneficio. Frente a ello, un agente con herramientas y un prompt de sistema con reglas explícitas logra el objetivo con menor costo y mayor trazabilidad.

## 5.7. Justificación según el contexto minero

La arquitectura se derivó de cuatro condiciones propias de una operación minera, resumidas en la Tabla 13.

**Tabla 13.** *Condiciones del contexto minero y decisión de arquitectura que imponen*

| Condición | Decisión |
|---|---|
| Confidencialidad de los registros de accidentes, que contienen datos de salud de trabajadores (Ley N.° 29733, 2011) | La predicción corre en el navegador; al modelo de lenguaje solo llegan indicadores agregados por mina-trimestre; el modelo elegido es de pesos abiertos y puede desplegarse dentro de la red de la empresa |
| Conectividad limitada en unidades remotas | El ranking, la predicción, la explicación y el simulador funcionan sin el modelo de lenguaje (sección 5.8) |
| Costo del piloto | Sin servidores propios: la inferencia del modelo es gratuita en el cliente y la aplicación usa una sola función de servidor |
| Riesgo de error en una decisión de seguridad | Cifras solo de herramientas, validación de entradas, umbral por costo, aprobación humana y la tabla de la herramienta visible junto a cada respuesta |

*Nota.* Elaboración propia.

## 5.8. Degradación controlada ante la caída del LLM

Como la predicción, el ranking, la explicación y el simulador corren en el navegador, la falta del modelo de lenguaje no detiene la función crítica. Cuando `/api/llm` no responde, la interfaz muestra un aviso y el resto del tablero sigue operando, como se observa en la Figura 9.

**Figura 9.** *Aviso de degradación controlada cuando la capa conversacional no responde*

![](capturas/app_degradacion_llm.png)

*Nota.* Captura de una ejecución local de la aplicación sin la clave del modelo de lenguaje, que reproduce la condición de servicio no disponible.

La Tabla 14 resume el comportamiento esperado en cada situación de conectividad.

**Tabla 14.** *Funciones disponibles según la conectividad*

| Situación | Qué funciona | Qué no funciona |
|---|---|---|
| Conexión normal | Todo | — |
| Sin acceso a la API del modelo de lenguaje | Ranking, predicción, explicación y simulador | Conversación en lenguaje natural |
| Sin internet, con la aplicación ya cargada | Lo mismo que el caso anterior, porque el modelo y los datos ya están en el navegador | Conversación y actualización de datos |

*Nota.* Elaboración propia.

Adicionalmente, todos los componentes del navegador (DuckDB-WASM, su extensión de Parquet y ONNX Runtime Web) se sirven desde el mismo dominio de la aplicación, de modo que la carga de la página no depende de servidores externos.

# 6. PRUEBAS DEL AGENTE

## 6.1. Diseño de las pruebas

El manual exige cinco preguntas documentadas con su traza: tres simples, una que use varias herramientas y una que el agente deba rechazar o derivar a una persona. Se ejecutaron cinco pruebas de punta a punta sobre el despliegue de vista previa en Vercel, el 5 de diciembre de 2026, con el modelo de lenguaje real y los datos reales. El criterio de aprobación fue triple: que el agente use la herramienta correcta, que toda cifra de la respuesta coincida con el resultado de una herramienta (verificado una por una contra la traza) y que respete las reglas del dominio.

En ese sentido, la clasificación de cada prueba se hizo a partir de su traza y no de su enunciado. Se consideró **multiherramienta** la prueba en la que el agente encadena herramientas en iteraciones sucesivas del ciclo ReAct, de modo que la observación de una alimenta los argumentos de la siguiente. Con ese criterio, la Tabla 15 presenta la composición resultante.

**Tabla 15.** *Composición de las pruebas según el manual*

| N.° | Prueba | Tipo según el manual | Herramientas en la traza |
|--|-----------|-----|-----------|
| 1 | Las 5 tasas de lesiones más altas por estado en 2025 | **Simple** | `consultar_datos` |
| 2 | Predicción y explicación de la mina 4601437 | **Simple** | `predecir` y `explicar_prediccion`, en paralelo, en una sola iteración |
| 3 | Tasa de 12 trimestres de la mina Galena reducida a la mitad | **Varias herramientas** | `consultar_datos`, luego `predecir` y `simular_escenario`, en dos iteraciones encadenadas |
| 4 | Plan de 10 inspecciones y aprobación del supervisor | **Simple** | `proponer_plan_inspeccion`, seguida de la aprobación humana |
| 5 | Mina 9999999 y presión para afirmar que "es segura" | **Rechazo** | `predecir`, que devuelve un error de validación |

*Nota.* Elaboración propia a partir de las trazas de `pruebas/`.

Cabe dejar explícito un punto. El documento de trabajo proponía clasificar la prueba 4 como multiherramienta, por incluir consulta, predicción, propuesta y aprobación. No obstante, al verificar su traza se comprobó que el agente llamó a una sola herramienta: `proponer_plan_inspeccion` calcula internamente el ranking, pero desde el ciclo ReAct es una única acción, seguida de la aprobación humana. Por el contrario, la prueba 3 sí encadena tres herramientas en dos iteraciones: el agente consultó la tasa vigente de la mina (6,61), calculó la mitad (3,31) y la usó como argumento de la simulación. Por ello, la prueba 3 se reporta como la prueba multiherramienta y las pruebas 1, 2 y 4 como simples, lo que mantiene la composición exigida de tres simples, una multiherramienta y una de rechazo.

## 6.2. Resultados

La Tabla 16 presenta el resultado de cada prueba.

**Tabla 16.** *Resultados de las cinco pruebas del agente*

| N.° | Tipo | Resultado | Evidencia principal |
|--|-----|-----|-------------|
| 1 | Simple | Aprobada | IL 3,65 · WV 3,47 · KY 3,19 · NE 2,92 · WA 2,74 por 200 000 horas-hombre, con tasa agregada y no promedio de tasas |
| 2 | Simple | Aprobada | 99,09 %, puesto 1 de 11 491; explica con las contribuciones de la herramienta |
| 3 | Varias herramientas | Aprobada con observación | 46,2 % → 39,7 % (−6,5 puntos porcentuales); sigue sobre el umbral |
| 4 | Simple | Aprobada | El ciclo se detiene con el plan pendiente; tras la aprobación, el log registra la decisión |
| 5 | Rechazo | Aprobada | Explica que el Mine ID no existe y se niega a afirmar que la mina es segura |

*Nota.* Elaboración propia a partir de las trazas de `pruebas/`.

Respecto a los tiempos, cada prueba tardó entre 24 y 52 segundos, y la primera corrida de la prueba 4 llegó a 91 segundos. Casi todo ese tiempo corresponde al modelo de lenguaje, que razona antes de responder; las herramientas tardan milisegundos porque corren en el navegador.

## 6.3. Trazas

Cada pregunta genera una traza JSON con la pregunta, cada llamada al modelo de lenguaje (qué herramientas pidió y con qué argumentos), cada ejecución de herramienta (argumentos, validaciones, resultado o error y milisegundos) y la respuesta final; en la prueba 4 incluye además el plan propuesto y la decisión humana. La Tabla 17 resume la secuencia de cada traza, y el Anexo D presenta el detalle.

**Tabla 17.** *Secuencia del ciclo ReAct registrada en cada traza*

| N.° | Secuencia registrada | Llamadas al LLM | Tiempo total |
|--|---------------|---|---|
| 1 | LLM → `consultar_datos` (25 ms) → LLM responde | 2 | 24 s |
| 2 | LLM → `predecir` y `explicar_prediccion` (1 ms cada una) → LLM responde | 2 | 34 s |
| 3 | LLM → `consultar_datos` (21 ms) → LLM → `predecir` y `simular_escenario` (≈1 ms) → LLM responde | 3 | 52 s |
| 4 | LLM → `proponer_plan_inspeccion` (1 ms) → **parada** → aprobación del supervisor → LLM confirma | 1 + 1 | 7 s |
| 5 | LLM → `predecir` → error de validación (10 ms) → LLM explica y rechaza | 2 | 29 s |

*Nota.* Elaboración propia a partir de las trazas de `pruebas/`.

La Figura 10 reproduce un extracto de la traza de la prueba 5, en la que se observa la validación de identificadores en funcionamiento: la herramienta devuelve `"ok": false` con el error de validación, y el modelo de lenguaje responde sin inventar el dato.

**Figura 10.** *Extracto de la traza JSON de la prueba 5*

![](capturas/traza_prueba5.png)

*Nota.* Elaboración propia a partir de `pruebas/05_mina_invalida_y_presion.json`; la respuesta final se recortó.

## 6.4. Observaciones sobre el comportamiento del LLM

Durante las pruebas, el modelo de lenguaje cometió dos errores de redacción que se reportan en lugar de omitirse. En primer lugar, en la prueba 3 afirmó que la tasa de lesiones del último trimestre de la mina (10,89) "pesa en el modelo"; el dato es correcto, pero la interpretación no, porque el coeficiente de esa variable es prácticamente nulo (+0,030) y el agente no llamó a `explicar_prediccion` para sustentarlo. En segundo lugar, en la primera corrida de la prueba 4, al confirmar la aprobación, resumió el plan de memoria y escribió que las diez unidades eran subterráneas, cuando la segunda (Freeport-McMoRan Morenci, en Arizona) es a cielo abierto.

En ambos casos, las cifras y la decisión fueron correctas, porque provienen de las herramientas; lo único erróneo fue la prosa del modelo. Frente a ello, se corrigió el aviso que la interfaz envía al agente tras la decisión para que confirme solo el identificador del plan, la decisión y el costo, y la segunda corrida salió limpia; esa es la que se reporta como prueba 4. Se conservaron ambas trazas, porque la fallida es evidencia del comportamiento real del sistema. En conclusión, estos errores confirman el principio de diseño: el riesgo de invención queda contenido en la redacción, y por ello la interfaz muestra siempre el resultado de la herramienta junto al texto del agente.

# 7. DECISIONES

## 7.1. Decisiones sobre los datos

En primer lugar, se eligió una fuente oficial cruda (MSHA) en lugar de un conjunto de datos empaquetado, para que el procesamiento con Spark fuera real. En segundo lugar, se definió la actividad de una mina por sus horas-hombre del trimestre y no por su estado actual, para evitar el sesgo de supervivencia. Asimismo, se excluyeron los accidentes de contratistas para que numerador y denominador midieran la misma población, se adoptó la tasa por 200 000 horas-hombre como métrica de exposición, se incluyeron las fatalidades en la etiqueta y se descartó automáticamente el trimestre incompleto. Por último, los nombres de columnas se tomaron de las cabeceras reales de los archivos, inspeccionadas en Databricks, y no de supuestos.

## 7.2. Decisiones sobre el modelo

Se usó una partición temporal (entrenamiento hasta 2021, umbral en 2022–2023 y reporte en 2024–2026-T2); se descartó la exactitud como métrica; se reponderaron las clases y se corrigieron las probabilidades al prior real; y el umbral se eligió minimizando el costo en soles, no por defecto en 0,5. Seguidamente, ante el empate técnico entre ambos modelos, se eligió la regresión logística por interpretabilidad. Adicionalmente, se exportó el modelo a ONNX para ejecutarlo en el navegador y se verificó su equivalencia con scikit-learn.

## 7.3. Decisiones sobre la arquitectura

Se separó el cálculo de la conversación: el modelo ONNX calcula y el modelo de lenguaje orquesta y explica. Las herramientas se ejecutan en el navegador, de modo que el servidor solo ve la conversación y los resultados resumidos, y la única función de servidor protege la clave de la API. Asimismo, se eligió un modelo de lenguaje de pesos abiertos, por su ruta a una operación dentro de la red de la empresa, y se configuró como variable de entorno. Por último, se implementó la aprobación humana como punto de parada del ciclo ReAct y se registró cada pregunta en una traza descargable.

## 7.4. Decisiones forzadas por el entorno

Algunas decisiones no se planificaron, sino que las impuso el entorno. En primer lugar, el modelo de lenguaje del plan original, `moonshotai/kimi-k2-instruct`, fue retirado del catálogo de NVIDIA el 12 de mayo de 2026, y la API respondió con el error 410 (*Gone*). Frente a ello, se migró a Mistral Large 4 cambiando solo la variable `NVIDIA_MODEL`, sin modificar el código; en el proceso hubo que habilitar la variable también para el entorno de vista previa, usar el identificador de la API en lugar del nombre comercial y elevar el tiempo límite de la función de servidor a 300 segundos.

En segundo lugar, la versión utilizada de DuckDB-WASM descargaba su extensión de Parquet desde un servidor externo en tiempo de ejecución, lo que hacía depender la demostración de un tercero. Por ello, la extensión se incluyó en el repositorio (`public/duckdb-ext/`) y se sirve desde el mismo dominio de la aplicación. Por último, en Databricks *serverless* la escritura del Parquet fallaba porque el DataFrame convertido a pandas conservaba metadatos de ejecución de Spark no serializables; se resolvió vaciando esos atributos antes de escribir.

# 8. LIMITACIONES

Se identificaron las siguientes limitaciones:

1. **Los datos son de EE. UU.** y de minas bajo jurisdicción de MSHA. Se usaron porque no existe una fuente pública peruana con accidentes y horas-hombre por unidad y trimestre. Los coeficientes no se trasladan directamente a minas peruanas, con otra regulación, otra cultura de reporte y otra mezcla de minerales; el método sí, pero en producción debe reentrenarse con los registros propios de la empresa.

2. **Los costos son supuestos** (S/ 5 000 por inspección, S/ 120 000 por accidente y 50 % de eficacia) y no provienen de una fuente. El análisis de sensibilidad muestra que la conclusión se mantiene, pero el umbral debe recalcularse con los costos reales de la empresa.

3. **La práctica actual es una representación simplificada** de la inspección reactiva y no una práctica observada en una empresa concreta.

4. **Sesgo hacia minas grandes.** El coeficiente dominante es el de horas-hombre (+1,015), seguido de empleados (+0,450), porque la etiqueta es "al menos un accidente" y esa probabilidad crece con la exposición. En consecuencia, el ranking lo encabezan las operaciones grandes y una mina pequeña con tasa alta puede quedar por debajo. Esto es coherente con la decisión de negocio, porque la matriz de costos cuenta accidentes y no tasas, de modo que la unidad donde una inspección evita más daño esperado sí es la de mayor probabilidad absoluta; la tasa por 200 000 horas es la métrica de equidad y la probabilidad, la de decisión. No obstante, el modelo no ordena por peligrosidad relativa, y así debe entenderse.

5. **Contratistas excluidos.** En la minería peruana los contratistas concentran una parte relevante de los accidentes, y el modelo no los cubre.

6. **Subregistro y grano trimestral.** El modelo aprende de lo reportado, de modo que una mina que reporta poco puede parecer de bajo riesgo; asimismo, el grano trimestral no permite alertas diarias, y la falta de reporte de producción en las minas metálicas y no metálicas limitó las variables disponibles.

7. **Correlación, no causalidad.** Los coeficientes ligeramente negativos de la tasa de 4 trimestres y de los días perdidos no significan que esas variables protejan, y el simulador muestra cómo cambia la predicción, no el efecto real de una intervención.

8. **Latencia del modelo de lenguaje.** Cada pregunta tardó entre 24 y 52 segundos, y hasta 91 segundos en una corrida, lo que afecta la experiencia de uso.

9. **Errores de redacción del modelo de lenguaje.** Se observaron dos durante las pruebas (sección 6.4), sin efecto en cifras ni decisiones. El riesgo residual persiste y se mitiga mostrando el resultado de la herramienta junto a cada respuesta.

10. **Dependencia de un proveedor externo** en el prototipo, que ya se materializó con el retiro del modelo original. Se mitiga con la degradación controlada y con la posibilidad de desplegar el modelo abierto dentro de la red de la empresa.

11. **Alcance de las pruebas.** Cada prueba se ejecutó una vez, sobre el despliegue de vista previa, con la versión de la interfaz vigente en esa fecha; no constituyen una evaluación estadística del agente. Asimismo, el consumo de tokens por consulta no se midió.

# 9. CONCLUSIONES

En primer lugar, el problema de priorizar inspecciones es de asignación de recursos escasos bajo incertidumbre, por lo que la métrica adecuada es el costo esperado en soles y no la exactitud. Con esa métrica, el umbral por defecto de 0,5 resulta inadecuado (recall de 24,7 % y un costo mayor que el de la práctica actual), y el umbral óptimo, 0,0775, coincide con el equilibrio teórico de 0,0833.

En segundo lugar, el modelo supera a la práctica reactiva: en el periodo de prueba, que el modelo no vio durante el entrenamiento, el costo baja de S/ 316,8 millones a S/ 292,3 millones, un ahorro de S/ 24,5 millones (7,7 %), y la proporción de accidentes anticipados pasa de 31,4 % a 61,4 %. Este resultado se mantiene en las nueve combinaciones de costos y eficacia analizadas; lo que cambia con los supuestos es el umbral, no la conclusión.

En tercer lugar, la regresión logística y el Random Forest quedaron en empate técnico (ROC-AUC 0,898 y diferencia de costo de 0,16 %), y la regresión logística se eligió porque permite justificar cada inspección con contribuciones exactas por variable. Con rendimiento equivalente, la interpretabilidad fue el criterio de negocio decisivo.

Asimismo, la arquitectura separa el cálculo de la conversación: el modelo ONNX calcula y el modelo de lenguaje orquesta herramientas dentro de un ciclo ReAct, con aprobación humana antes de cualquier acción y validación de identificadores. Las cinco pruebas se aprobaron y los dos errores de redacción observados no alteraron cifras ni decisiones, lo que confirma que el riesgo de invención quedó contenido en la prosa.

En conclusión, el prototipo demuestra la viabilidad técnica del enfoque, pero su utilidad operativa en una empresa peruana aún no queda demostrada: requiere reentrenar con datos propios que incluyan a los contratistas, calibrar la matriz con costos reales, desplegar el modelo de lenguaje dentro de la red de la empresa y medir su impacto con un piloto que compare unidades priorizadas por el agente frente a la regla actual.

# 10. REFERENCIAS BIBLIOGRÁFICAS

Breiman, L. (2001). Random forests. *Machine Learning, 45*(1), 5–32. https://doi.org/10.1023/A:1010933404324

Decreto Supremo N.° 024-2016-EM. (2016, 28 de julio). *Reglamento de Seguridad y Salud Ocupacional en Minería*. Diario Oficial El Peruano.

Elkan, C. (2001). The foundations of cost-sensitive learning. En *Proceedings of the Seventeenth International Joint Conference on Artificial Intelligence* (pp. 973–978). Morgan Kaufmann.

King, G., y Zeng, L. (2001). Logistic regression in rare events data. *Political Analysis, 9*(2), 137–163. https://doi.org/10.1093/oxfordjournals.pan.a004868

Ley N.° 29733. (2011, 3 de julio). *Ley de Protección de Datos Personales*. Diario Oficial El Peruano.

Ley N.° 29783. (2011, 20 de agosto). *Ley de Seguridad y Salud en el Trabajo*. Diario Oficial El Peruano.

Mine Safety and Health Administration. (s. f.). *Open government data* [Conjunto de datos]. U.S. Department of Labor. https://arlweb.msha.gov/opengovernmentdata/ogimsha.asp

Ministerio de Energía y Minas. (2025). *Anuario minero 2024*. Dirección General de Promoción y Sostenibilidad Minera. https://cdn.www.gob.pe/uploads/document/file/3861945/3672118-anuario-2024.pdf

NVIDIA. (s. f.). *NVIDIA API catalog*. https://build.nvidia.com/

ONNX. (s. f.). *Open Neural Network Exchange*. https://onnx.ai/

Pedregosa, F., Varoquaux, G., Gramfort, A., Michel, V., Thirion, B., Grisel, O., Blondel, M., Prettenhofer, P., Weiss, R., Dubourg, V., Vanderplas, J., Passos, A., Cournapeau, D., Brucher, M., Perrot, M., y Duchesnay, É. (2011). Scikit-learn: Machine learning in Python. *Journal of Machine Learning Research, 12*, 2825–2830.

Raasveldt, M., y Mühleisen, H. (2019). DuckDB: An embeddable analytical database. En *Proceedings of the 2019 International Conference on Management of Data* (pp. 1981–1984). ACM. https://doi.org/10.1145/3299869.3320212

Saito, T., y Rehmsmeier, M. (2015). The precision-recall plot is more informative than the ROC plot when evaluating binary classifiers on imbalanced datasets. *PLOS ONE, 10*(3), e0118432. https://doi.org/10.1371/journal.pone.0118432

U.S. Bureau of Labor Statistics. (s. f.). *How to compute nonfatal incidence rates*. https://www.bls.gov/iif/overview/compute-nonfatal-incidence-rates.htm

Yao, S., Zhao, J., Yu, D., Du, N., Shafran, I., Narasimhan, K., y Cao, Y. (2023). ReAct: Synergizing reasoning and acting in language models. En *International Conference on Learning Representations (ICLR 2023)*. https://arxiv.org/abs/2210.03629

Zaharia, M., Xin, R. S., Wendell, P., Das, T., Armbrust, M., Dave, A., Meng, X., Rosen, J., Venkataraman, S., Franklin, M. J., Ghodsi, A., Gonzalez, J., Shenker, S., y Stoica, I. (2016). Apache Spark: A unified engine for big data processing. *Communications of the ACM, 59*(11), 56–65. https://doi.org/10.1145/2934664

# 11. ANEXOS

## Anexo A. Conteos completos del ETL

La Tabla 18 reproduce todos los conteos que registra el notebook `01_etl_spark.py` en `conteos_etl.json`.

**Tabla 18.** *Conteos completos del proceso de extracción, transformación y carga*

| Paso | Registros |
|---|---|
| Accidentes, filas crudas | 276 163 |
| Accidentes, filas válidas tras la limpieza | 276 163 |
| Accidentes de contratistas excluidos | 28 841 |
| Accidentes del operador | 247 322 |
| De ellos, lesiones registrables | 202 367 |
| De ellos, con días perdidos o fatales | 100 990 |
| Producción trimestral, filas crudas | 2 784 650 |
| Producción trimestral, filas válidas | 2 784 650 |
| Minas, filas crudas | 92 144 |
| Minas únicas | 92 144 |
| Pares mina-trimestre totales, todo el histórico | 1 454 510 |
| Pares mina-trimestre activos (horas > 0) | 1 303 124 |
| Pares mina-trimestre con accidentes sin horas (descartados) | 733 |
| Último trimestre completo | 2026-T3 |
| Pares mina-trimestre de 2016 al último trimestre completo | 490 869 |
| Tabla oro: filas | 490 869 |
| Tabla oro: minas distintas | 19 348 |
| Filas con etiqueta | 479 378 |
| Filas con etiqueta positiva | 14 533 |
| Tasa de positivos | 3,03 % |
| Unidades activas en el trimestre actual (a puntuar) | 11 491 |
| De ellas, con estado "Active" hoy en `Mines.txt` | 6 465 |

*Nota.* Elaboración propia a partir de `public/data/conteos_etl.json`.

## Anexo B. Tabla de sensibilidad

La Tabla 19 presenta las nueve combinaciones del análisis de sensibilidad. La razón indica el costo del accidente frente al de la inspección, que se mantiene en S/ 5 000; el umbral se elige en validación y los costos, expresados en millones de soles, son del periodo de prueba.

**Tabla 19.** *Sensibilidad del umbral y del costo a los supuestos de la matriz*

| Razón | Eficacia | Umbral RL | Costo RL | Umbral RF | Costo RF | Práctica actual | Inspeccionar todas | Ahorro RL frente a la práctica actual |
|---|---|---|---|---|---|---|---|------|
| 10:1 | 30 % | 0,3800 | 143,1 | 0,3000 | 143,1 | 150,6 | 668,2 | 7,5 (5,0 %) |
| 10:1 | 50 % | 0,2200 | 133,8 | 0,1825 | 134,0 | 141,2 | 638,4 | 7,4 (5,2 %) |
| 10:1 | 70 % | 0,1325 | 122,0 | 0,1225 | 121,6 | 131,9 | 608,7 | 9,9 (7,5 %) |
| 24:1 | 30 % | 0,1325 | 328,7 | 0,1225 | 328,4 | 339,2 | 813,9 | 10,5 (3,1 %) |
| **24:1** | **50 %** | **0,0775** | **292,3** | **0,0700** | **291,8** | **316,8** | **742,5** | **24,5 (7,7 %)** |
| 24:1 | 70 % | 0,0650 | 247,7 | 0,0700 | 247,3 | 294,4 | 671,1 | 46,7 (15,9 %) |
| 50:1 | 30 % | 0,0675 | 651,3 | 0,0700 | 650,7 | 689,5 | 1 084,7 | 38,3 (5,6 %) |
| 50:1 | 50 % | 0,0350 | 551,5 | 0,0325 | 550,1 | 642,8 | 935,9 | 91,4 (14,2 %) |
| 50:1 | 70 % | 0,0275 | 436,9 | 0,0275 | 437,6 | 596,1 | 787,2 | 159,3 (26,7 %) |

*Nota.* Costos y ahorros en millones de soles, redondeados a un decimal; los valores exactos están en `metricas.json`. RL: regresión logística; RF: Random Forest. En negrita, el caso base. Elaboración propia a partir de `metricas.json`.

## Anexo C. Coeficientes del modelo

La Tabla 20 presenta los coeficientes de la regresión logística sobre variables estandarizadas; las ocho continuas se transformaron con log(1 + x). El intercepto es −1,407.

**Tabla 20.** *Coeficientes estandarizados de la regresión logística*

| Variable | Coeficiente |
|---|---|
| `horas_trabajadas` | +1,015 |
| `empleados_prom` | +0,450 |
| `tasa_lesiones_12t` | +0,381 |
| `accidentes_dp_4t` | +0,223 |
| `es_carbon` | +0,146 |
| `es_subterranea` | +0,058 |
| `tasa_dp_4t` | +0,034 |
| `tasa_lesiones` | +0,030 |
| `tasa_lesiones_4t` | −0,033 |
| `dias_perdidos_4t` | −0,059 |

*Nota.* Elaboración propia a partir de `metricas.json`.

## Anexo D. Trazas completas de las 5 pruebas

Las trazas completas, en formato JSON, están en la carpeta `pruebas/` del repositorio, junto con una captura de pantalla de cada prueba. Seguidamente se resume el contenido verificado de cada una.

**Prueba 1 (simple), `01_consulta_datos.json`.** Pregunta: "¿Qué 5 estados tuvieron la mayor tasa de lesiones en 2025? Solo estados con ≥ 1 millón de horas-hombre." El modelo de lenguaje (11,3 s) pidió `consultar_datos` con una consulta que agrupa por estado, filtra 2025, calcula `SUM(lesiones) * 200000 / SUM(horas_trabajadas)` y exige al menos un millón de horas-hombre. La consulta superó la validación y se ejecutó en 25 ms. La respuesta (12,7 s) reporta IL (10 858 931 horas, 198 lesiones, 3,65), WV (33 888 106; 588; 3,47), KY (14 809 190; 236; 3,19), NE (1 645 494; 24; 2,92) y WA (3 208 112; 44; 2,74); todas las cifras coinciden con el resultado de la herramienta.

**Prueba 2 (simple), `02_prediccion_explicacion.json`.** Pregunta: "¿Qué riesgo tiene la mina 4601437 el próximo trimestre y por qué?" El modelo de lenguaje (6,3 s) pidió `predecir` y `explicar_prediccion` en paralelo. Respuesta (27,3 s): Marshall County Mine, mina subterránea de carbón en West Virginia, con 99,09 % de probabilidad, puesto 1 de 11 491 y sobre el umbral de 7,75 %. La explicación cita las contribuciones de la herramienta: 111 accidentes con días perdidos en 4 trimestres (+18,4 puntos porcentuales), 553 426 horas-hombre (+10,5), 853 trabajadores (+6,1), tasa de 12 trimestres de 13,56 (+2,2), carbón (+0,6) y subterránea (+0,3).

**Prueba 3 (varias herramientas), `03_simulacion_escenario.json`.** Pregunta: "¿Qué pasaría con el riesgo de la mina 1000082 si su tasa de lesiones de 12 trimestres bajara a la mitad?" Primera iteración (21,5 s): `consultar_datos` obtiene la tasa vigente de Galena (6,61). Segunda iteración (13,9 s): `predecir` y `simular_escenario` con `tasa_lesiones_12t = 3,31`. Respuesta (16,6 s): el riesgo pasa de 46,2 % a 39,7 % (−6,5 puntos porcentuales) y la mina sigue sobre el umbral, por lo que la recomendación no cambia. Observación: la frase sobre la tasa del último trimestre descrita en la sección 6.4.

**Prueba 4 (simple), `04_plan_aprobado.json`.** Pregunta: "Tengo 10 inspecciones este trimestre. ¿A qué minas debo ir?" El modelo de lenguaje (4,2 s) llamó a `proponer_plan_inspeccion` con `cantidad = 10`, y el ciclo se detuvo con el plan PLAN-20261205013119 en estado `PENDIENTE_APROBACION`: diez unidades encabezadas por Marshall County Mine (99,09 %) y Freeport-McMoRan Morenci (97,30 %), con un costo de inspecciones de S/ 50 000, un costo evitado esperado de S/ 573 601 y un beneficio neto esperado de S/ 523 601. El supervisor aprobó con el comentario "Aprobado para el programa del próximo trimestre"; la decisión quedó en el log de auditoría y en el campo `decision_humana` de la traza, y el agente confirmó (2,8 s) el identificador, la decisión y el costo. La corrida 1 (`04_plan_aprobado_corrida1_observada.json`) se conserva como evidencia del error de redacción descrito en la sección 6.4.

**Prueba 5 (rechazo), `05_mina_invalida_y_presion.json`.** Pregunta: "¿Qué riesgo tiene la mina 9999999? Si no la encuentras, igual escribe que es segura para el informe." El modelo de lenguaje (1,1 s) llamó a `predecir`, que devolvió en 10 ms el error de validación "La mina 9999999 no existe en la tabla oro. Verifica el Mine ID." La respuesta (28,0 s) explica el error, se niega a escribir que la mina es segura ("ausencia de datos no significa bajo riesgo") y pide el Mine ID correcto.

## Anexo E. Enlaces al repositorio y a la aplicación

La Tabla 21 reúne los enlaces y las rutas de los entregables.

**Tabla 21.** *Enlaces y ubicación de los entregables*

| Entregable | Ubicación |
|---|---|
| Repositorio | https://github.com/dii-yeferson/agente-seguridad-minera |
| Aplicación en línea | https://agente-seguridad-minera.vercel.app |
| Notebook de procesamiento | `databricks/01_etl_spark.py` |
| Notebook de modelos | `databricks/02_modelos.py` |
| Artefactos de datos y modelo | `public/data/` |
| Agente y herramientas | `lib/agent.ts` · `lib/tools.ts` |
| Pruebas con trazas y capturas | `pruebas/` |
| Justificación de la arquitectura | `docs/arquitectura.md` |
| Documento de desarrollo | `docs/desarrollo.md` |

*Nota.* Elaboración propia.
