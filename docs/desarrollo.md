<!-- portada-inicio -->

TECSUP

Carrera de Big Data y Ciencia de Datos (C28) — 6.º ciclo

Curso: Big Data Analytics Avanzado (C64893) — Periodo 2026-2

**DOCUMENTO DE DESARROLLO DEL AGENTE DE IA PARA LA PRIORIZACIÓN DE INSPECCIONES DE SEGURIDAD MINERA**

Registro cronológico de la construcción del proyecto

Autor: Diego Yeferson Quispe Huamani

Docente: Julio César Quevedo Yomona

Lima – Perú, 2026

<!-- portada-fin -->

# PRESENTACIÓN

El presente documento describe cómo se construyó el proyecto: las decisiones tomadas, los problemas encontrados y la forma en que se resolvieron, en el orden en que ocurrieron. En ese sentido, no repite el planteamiento del problema, los resultados ni las conclusiones, que se encuentran en el informe (`docs/informe.md`). El repositorio está en https://github.com/dii-yeferson/agente-seguridad-minera y la aplicación, en https://agente-seguridad-minera.vercel.app.

<!-- indice-general -->

<!-- indice-figuras -->

<!-- indice-tablas -->

# 1. DEFINICIÓN DEL CASO

## 1.1. Criterios de selección

Antes de elegir el caso se definieron cuatro criterios. En primer lugar, que el ciclo del agente fuera natural y no forzado: muchos proyectos colocan la aprobación humana como un botón decorativo, de modo que se buscó un problema en el que la decisión fuera genuinamente del usuario. En segundo lugar, que los datos permitieran trabajo real de big data y no un archivo CSV ya limpio. En tercer lugar, que la métrica de negocio fuera cuantificable en dinero. Por último, que el tema fuera distinto al de los demás grupos, según la restricción del enunciado.

## 1.2. Casos descartados

Con esos criterios se evaluaron cinco casos alternativos, que se resumen en la Tabla 1.

**Tabla 1.** *Casos evaluados y motivo de descarte*

| Caso evaluado | Motivo del descarte |
|---|---|
| Mantenimiento predictivo de equipos | Es el ejemplo que da el enunciado; alto riesgo de coincidir con otros grupos |
| Calidad en planta concentradora (flotación) | El conjunto de datos *Quality Prediction in a Mining Process* es muy conocido y ya se había usado en clase |
| Gases y ventilación en mina subterránea | Habría requerido datos sintéticos que no podían generarse de forma defendible en el plazo |
| Despacho de flota de acarreo | Igual que el anterior: una simulación costosa en tiempo |
| Agua, efluentes y relaves | Viable, pero con menor volumen de datos reales disponibles |

*Nota.* Elaboración propia.

## 1.3. Caso elegido

Frente a ello, se eligió la **priorización de inspecciones de seguridad en unidades mineras**. Un área de seguridad tiene presupuesto y personal limitados y no puede inspeccionar todas las unidades; hoy la decisión se toma por criterio, por rotación o por lo ocurrido el periodo anterior. Como resultado, se gastan inspecciones en unidades que estaban bien y se llega tarde a las que no.

El usuario del agente es el supervisor o jefe de seguridad del corporativo. El ciclo consultar, predecir, proponer y aprobar corresponde a la decisión real que esa persona toma, lo que satisface el primer criterio.

# 2. SELECCIÓN Y OBTENCIÓN DE LOS DATOS

## 2.1. Fuente

Se descartaron los repositorios de conjuntos de datos empaquetados y se recurrió a la fuente oficial cruda: el portal de datos abiertos de la Mine Safety and Health Administration (MSHA), agencia del Departamento de Trabajo de EE. UU., disponible en https://arlweb.msha.gov/opengovernmentdata/ogimsha.asp.

La elección respondió a cuatro razones. En primer lugar, la fuente contiene datos públicos desde el año 2000 sobre minas, accidentes, lesiones, producción, violaciones e inspecciones. En segundo lugar, son varias tablas relacionables y no un archivo plano, lo que justifica el uso de Spark con cruces reales. Asimismo, los archivos vienen crudos, lo que obliga a una limpieza y un tipado genuinos. Por último, cada conjunto de datos tiene su archivo de definiciones con el significado de cada columna.

## 2.2. Archivos utilizados

De los veinte conjuntos de datos disponibles se usaron tres, descritos en la Tabla 2.

**Tabla 2.** *Archivos de MSHA utilizados*

| Archivo | Contenido | Rango | Clave |
|----------|---------------|-----|-------|
| `Mines.zip` | Minas bajo jurisdicción de MSHA: estado, dueño, operador, códigos de mineral y atributos físicos | Desde 1970 | `MINE_ID` |
| `Accidents.zip` | Accidentes, lesiones y enfermedades (formulario MSHA 7000-1): tipo, ubicación, días perdidos y grado de lesión | Desde 2000 | `DOCUMENT_NO` |
| `MinesProdQuarterly.zip` | Empleo y producción por trimestre y subunidad, incluidas las horas-hombre | Desde 2000 | `MINE_ID` + trimestre |

*Nota.* Elaboración propia.

Los tres archivos comprimidos se cargaron al volumen `/Volumes/workspace/default/msha_raw` de Databricks, como se observa en la Figura 1.

**Figura 1.** *Archivos comprimidos de MSHA cargados en el volumen de Databricks*

![](capturas/databricks_volumen_zip.png)

*Nota.* Captura del volumen `msha_raw`: `Accidents.zip` (50,02 MB), `Mines.zip` (6,99 MB) y `MinesProdQuarterly.zip` (51,87 MB), junto con las carpetas `extraido` y `salida`.

Una vez descomprimidos, los archivos ocupan 229,6 MB (`Accidents.txt`), 39,5 MB (`Mines.txt`) y 264,0 MB (`MinesProdQuarterly.txt`), alrededor de 530 MB en total. La Figura 2 muestra la carpeta de extracción; Databricks expresa los tamaños en unidades binarias, por lo que las cifras aparecen como 218,98 MB, 37,63 MB y 251,75 MB.

**Figura 2.** *Archivos descomprimidos en la carpeta `extraido` del volumen*

![](capturas/databricks_extraido_txt.png)

*Nota.* Captura de `msha_raw/extraido` en Databricks.

## 2.3. Inspección del formato

Los archivos de definiciones no estaban disponibles al momento de la descarga, de modo que, en lugar de suponer nombres de columnas, se leyó la cabecera directamente de los archivos. Con ese objetivo, se ejecutó en Databricks una celda que abre cada ZIP sin descomprimirlo y muestra el nombre del archivo interno, su tamaño, la cabecera y dos filas de ejemplo:

```python
import zipfile, os

RUTA = "/Volumes/workspace/default/msha_raw"

for z in ["Accidents.zip", "Mines.zip", "MinesProdQuarterly.zip"]:
    with zipfile.ZipFile(os.path.join(RUTA, z)) as zf:
        print("=" * 100)
        print("ZIP:", z)
        for info in zf.infolist():
            print(f"  archivo interno: {info.filename}  ({info.file_size/1e6:.1f} MB)")
        with zf.open(zf.infolist()[0]) as f:
            for i in range(3):
                print("  ", f.readline().decode("latin-1", errors="replace").rstrip())
```

Respecto a los hallazgos, la inspección mostró cuatro rasgos del formato. En primer lugar, el delimitador es la barra vertical (`|`) y no la coma. En segundo lugar, la primera fila es la cabecera con los nombres reales de campo. Asimismo, los valores de texto vienen entre comillas y algunos campos narrativos contienen saltos de línea internos, lo que obliga a configurar el lector para respetar las comillas en lugar de partir por línea. Por último, cada columna con código trae a su lado su columna de texto decodificada (por ejemplo, `DEGREE_INJURY_CD` y `DEGREE_INJURY`), lo que permitió documentar los significados sin depender de los archivos de definiciones.

La salida de la celda mostró, para cada archivo, el nombre interno, su tamaño y la cabecera con los nombres reales de los campos, que son los que usa el notebook de procesamiento.

# 3. DECISIONES METODOLÓGICAS

Las decisiones de esta sección se tomaron antes de escribir el proceso de transformación, porque cada una cambia el resultado del modelo.

## 3.1. Filtro de minas activas por horas-hombre y no por estado actual

La tabla de minas incluye `CURRENT_MINE_STATUS`, pero ese campo refleja el estado de hoy y no el del trimestre que se evalúa. Filtrar por "Active" habría eliminado toda mina que operó en 2016 y cerró después, lo que introduce sesgo de supervivencia, agravado porque el cierre de una mina puede estar correlacionado con su accidentabilidad. Frente a ello, se filtró por `HOURS_WORKED > 0` en el trimestre, que indica que la mina efectivamente operó.

Como evidencia del impacto, en el último trimestre completo hay 11 491 unidades con horas reportadas, pero solo 6 465 figuran como "Active" hoy: el filtro por estado habría descartado el 44 % de las unidades.

## 3.2. Exclusión de accidentes de contratistas

El denominador de exposición (`HOURS_WORKED`) lo reportan los operadores; los contratistas reportan en un archivo distinto que no se usó. En ese sentido, incluir accidentes de contratistas en el numerador con solo las horas del operador en el denominador infla la tasa de forma desigual: las minas que tercerizan más se verían peores por una razón ajena a su exposición. Por ello, se excluyeron los registros con `CONTRACTOR_ID` informado, 28 841 de 276 163, es decir, el 10,4 %, y la exclusión quedó documentada como limitación.

## 3.3. Métrica de exposición: tasa por 200 000 horas-hombre

Se adoptó la tasa de incidencia estándar en seguridad:

```
tasa = (lesiones registrables / horas-hombre trabajadas) × 200 000
```

No se usó el conteo crudo de accidentes, porque una mina de 500 trabajadores con 10 accidentes no es más peligrosa que una de 20 con 3. Tampoco se usó la producción como denominador, porque los operadores de minas metálicas y no metálicas no están obligados a reportarla y esa columna viene vacía para buena parte del universo.

## 3.4. Construcción de la etiqueta y partición temporal

Para cada par mina-trimestre, las variables se construyen con información disponible hasta el trimestre *t*, y la etiqueta indica si hubo un accidente con días perdidos en el trimestre *t + 1*. Seguidamente, la partición se hizo de forma temporal y no aleatoria, como muestra la Tabla 3, porque una partición aleatoria sobre datos de panel filtra información del futuro al entrenamiento y sobreestima el desempeño.

**Tabla 3.** *Partición temporal*

| Conjunto | Periodo | Filas | Tasa de positivos |
|---|---|---|---|
| Entrenamiento | 2016–2021 | 276 389 | 3,20 % |
| Validación | 2022–2023 | 90 184 | 3,01 % |
| Prueba | 2024–2026-T2 | 112 805 | 2,64 % |

*Nota.* Elaboración propia.

# 4. PROCESAMIENTO CON SPARK

## 4.1. Entorno

El procesamiento se realizó en Databricks Free Edition con cómputo *serverless*. Se optó por trabajar íntegramente en la nube: ninguna etapa del proyecto corre en una máquina local. Asimismo, el repositorio de GitHub se conectó como carpeta Git dentro de Databricks, de modo que los notebooks se versionan junto con el resto del código; la Figura 3 muestra la carpeta `databricks/` del repositorio con los dos notebooks.

**Figura 3.** *Carpeta `databricks/` del repositorio con los notebooks versionados*

![](capturas/github_carpeta_databricks.png)

*Nota.* Captura del repositorio en GitHub.

Desde la carpeta Git se seleccionó la rama de trabajo y se ejecutaron los notebooks directamente desde el repositorio, de modo que el código ejecutado en Databricks es el mismo que está versionado.

## 4.2. Notebook `01_etl_spark.py`

El notebook ejecuta nueve etapas. En primer lugar, descomprime los tres ZIP dentro del volumen. Seguidamente, los lee con Spark usando `sep="|"`, cabecera y manejo de comillas con saltos de línea, y limpia y tipa las columnas. A continuación, agrega los datos a grano mina-trimestre, cruza las tres tablas por `MINE_ID` y calcula la tasa por 200 000 horas-hombre. Por último, detecta automáticamente el último trimestre completo y descarta el parcial, construye la etiqueta de *t + 1* y escribe la tabla oro en Parquet junto con el JSON de conteos.

## 4.3. Conteos del pipeline

Como evidencia del procesamiento, se registró el conteo de registros en cada etapa, que presenta la Tabla 4.

**Tabla 4.** *Conteos registrados en cada etapa del pipeline*

| Etapa | Registros |
|---|---|
| Accidentes, filas crudas | 276 163 |
| Producción trimestral, filas crudas | 2 784 650 |
| Minas, filas crudas | 92 144 |
| Accidentes de contratistas excluidos | 28 841 |
| Accidentes del operador | 247 322 |
| Lesiones registrables del operador | 202 367 |
| Accidentes con días perdidos | 100 990 |
| Pares mina-trimestre totales | 1 454 510 |
| Pares activos (horas > 0) | 1 303 124 |
| Descartados por accidentes sin horas | 733 |
| Periodo 2016 al último trimestre completo | 490 869 |
| **Tabla oro final** | **490 869 filas · 19 348 minas** |
| Filas con etiqueta | 479 378 |
| Filas con etiqueta positiva | 14 533 |
| **Tasa de positivos** | **3,03 %** |

*Nota.* Elaboración propia a partir de `conteos_etl.json`. Último trimestre completo detectado: 2026-T3.

La salida del notebook es `gold.parquet` (4,0 MB con compresión zstd) y `conteos_etl.json`, que la Figura 4 muestra en el volumen de salida junto con los artefactos del notebook de modelos.

**Figura 4.** *Artefactos generados en el volumen de salida de Databricks*

![](capturas/databricks_salida_artefactos.png)

*Nota.* Captura de `msha_raw/salida`: `conteos_etl.json`, `gold.parquet` (3,81 MB en unidades binarias), `metricas.json` y `modelo.onnx`.

El notebook 01 se ejecutó completo en Databricks; al terminar imprime el JSON de conteos de la Tabla 4 y escribe los archivos que muestra la Figura 4.

## 4.4. Problema encontrado: `PlanMetrics is not JSON serializable`

Al escribir el Parquet, la ejecución falló con el siguiente error:

```
TypeError: Object of type PlanMetrics is not JSON serializable
```

Respecto al diagnóstico, el error aparecía en `gold_pd.to_parquet()`. La causa es que, en Databricks *serverless* (Spark Connect), el método `.toPandas()` deja metadatos de ejecución de Spark en el atributo `.attrs` del DataFrame de pandas. Al escribir el Parquet, pandas intenta serializar esos atributos a JSON dentro de los metadatos del archivo y falla, porque `PlanMetrics` no es serializable.

Frente a ello, la solución fue vaciar los atributos antes de escribir, y la corrección se incorporó al script del repositorio:

```python
gold_pd.attrs = {}
for c in gold_pd.columns:
    gold_pd[c].attrs = {}

gold_pd.to_parquet(ruta, index=False, compression="zstd")
```

# 5. MODELADO

## 5.1. Notebook `02_modelos.py`

Se compararon dos modelos: una regresión logística y un Random Forest. Dado el desbalance de 3 % de positivos, se tomaron tres medidas. En primer lugar, ambos modelos usan `class_weight="balanced"`. En segundo lugar, la exactitud no se usa como criterio en ningún punto: se reportan ROC-AUC, PR-AUC, recall y el costo en soles. Por último, las probabilidades se recalibran al prior real tras el reponderado, con la corrección estándar:

```
p = (p_w · π) / (p_w · π + (1 − p_w)(1 − π))
```

donde π es la tasa de positivos del entrenamiento (3,2 %). El reponderado infla las probabilidades: una mina con 3 % de riesgo real podía mostrarse con 40 %, lo que también habría inflado el ahorro esperado del plan. La corrección no altera el ranking ni el AUC, pero hace que el supervisor vea cifras creíbles. Asimismo, todo lo que fija o muestra el umbral opera en esta misma escala corregida: el barrido de umbrales, el valor guardado en `metricas.json`, el tablero y las herramientas del agente.

## 5.2. Métrica de negocio y ajuste del umbral

Los costos se declararon explícitamente como supuestos, según la Tabla 5.

**Tabla 5.** *Supuestos de costo*

| Concepto | Valor |
|---|---|
| Costo de una inspección | S/ 5 000 |
| Costo de un accidente con días perdidos | S/ 120 000 |
| Eficacia de la inspección (accidentes evitados) | 50 % |

*Nota.* Valores supuestos, sin fuente; por eso se acompañan del análisis de sensibilidad de la sección 5.3.

El umbral se eligió barriendo de 0 a 1 y calculando el costo esperado en cada punto. Con 3 % de positivos el óptimo cae en valores bajos, de modo que el barrido se hizo cada 0,0025 hasta 0,20 y cada 0,01 a partir de ahí. La Figura 5 muestra la curva resultante; el umbral óptimo de la regresión logística es **7,75 %**.

**Figura 5.** *Costo total en validación según el umbral de decisión*

![](figuras/fig_costo_umbral.png)

*Nota.* Elaboración propia a partir de `metricas.json`.

Respecto a la validación teórica, el umbral de equilibrio económico es:

```
C_inspección / (eficacia × C_accidente) = 5 000 / (0,5 × 120 000) = 8,33 %
```

El umbral empírico (7,75 %) cae prácticamente sobre el teórico (8,33 %), lo que indica que el umbral no es arbitrario y que las probabilidades corregidas están bien calibradas.

## 5.3. Análisis de sensibilidad

Como los costos son supuestos, se hizo un barrido de nueve combinaciones: razón de costos de 10:1, 24:1 y 50:1 por eficacia de 30 %, 50 % y 70 %. La Tabla 6 presenta los resultados.

**Tabla 6.** *Sensibilidad del umbral y del costo a los supuestos*

| Razón | Eficacia | Umbral RL | Costo RL | Umbral RF | Costo RF | Regla actual | Todas |
|---|---|---|---|---|---|---|---|
| 10:1 | 30 % | 0,3800 | 143,1 | 0,3000 | 143,1 | 150,6 | 668,2 |
| 10:1 | 50 % | 0,2200 | 133,8 | 0,1825 | 134,0 | 141,2 | 638,4 |
| 10:1 | 70 % | 0,1325 | 122,0 | 0,1225 | 121,6 | 131,9 | 608,7 |
| 24:1 | 30 % | 0,1325 | 328,7 | 0,1225 | 328,4 | 339,2 | 813,9 |
| **24:1** | **50 %** | **0,0775** | **292,3** | **0,0700** | **291,8** | **316,8** | **742,5** |
| 24:1 | 70 % | 0,0650 | 247,7 | 0,0700 | 247,3 | 294,4 | 671,1 |
| 50:1 | 30 % | 0,0675 | 651,3 | 0,0700 | 650,7 | 689,5 | 1 084,7 |
| 50:1 | 50 % | 0,0350 | 551,5 | 0,0325 | 550,1 | 642,8 | 935,9 |
| 50:1 | 70 % | 0,0275 | 436,9 | 0,0275 | 437,6 | 596,1 | 787,2 |

*Nota.* Costos del periodo de prueba en millones de soles, redondeados a un decimal. RL: regresión logística; RF: Random Forest. En negrita, el caso base.

De la tabla se desprenden dos conclusiones. Por un lado, el umbral óptimo sí se mueve con los supuestos, de 0,0275 a 0,38, y en cada caso sigue a la fórmula teórica (por ejemplo, 0,38 frente a 0,33 teórico, y 0,0275 frente a 0,029). Por otro lado, en las nueve combinaciones el modelo supera tanto a la práctica actual como a inspeccionar todas las unidades, por lo que la conclusión es robusta aunque los supuestos de costo cambien.

## 5.4. Elección del modelo

La Tabla 7 presenta los resultados de ambos modelos en el conjunto de prueba.

**Tabla 7.** *Resultados de los dos modelos en el conjunto de prueba*

| Métrica | Regresión logística | Random Forest |
|---|---|---|
| ROC-AUC | 0,8977 | 0,8980 |
| PR-AUC | **0,4037** | 0,3999 |
| Umbral óptimo | 0,0775 | 0,0700 |
| Precisión | 0,2035 | 0,2009 |
| Recall | 0,6138 | 0,6239 |
| Costo total | S/ 292 300 000 | S/ 291 830 000 |

*Nota.* Elaboración propia a partir de `metricas.json`.

Respecto a los resultados, los dos modelos están empatados. La diferencia de ROC-AUC es de 0,0003, la PR-AUC favorece levemente a la regresión logística y la diferencia de costo es de S/ 470 000 sobre S/ 292 millones, es decir, 0,16 %, dentro del ruido. Asimismo, en la tabla de sensibilidad el modelo con menor costo se alterna entre ambos según el escenario, lo que confirma que no hay una diferencia real de desempeño.

En consecuencia, se eligió la **regresión logística**. Con rendimiento equivalente, el desempate es de negocio: la regresión logística es interpretable y el Random Forest no. En seguridad minera el supervisor debe poder justificar ante su jefatura por qué inspecciona una unidad específica, y los coeficientes lo permiten. Adicionalmente, la elección hace que la herramienta `explicar_prediccion` entregue contribuciones exactas en lugar de aproximaciones.

## 5.5. Comparación con la práctica actual

La Tabla 8 compara el modelo con las estrategias de referencia en el periodo de prueba.

**Tabla 8.** *Comparación con la práctica actual en el periodo de prueba*

| Estrategia | Inspecciones | Costo total | Recall |
|---|---|---|---|
| No inspeccionar ninguna | 0 | S/ 357 000 000 | 0 % |
| Inspeccionar todas | 112 805 | S/ 742 525 000 | 100 % |
| Práctica actual (donde hubo accidente el trimestre anterior) | 3 169 | S/ 316 805 000 | 31,4 % |
| **Modelo con umbral óptimo** | **8 972** | **S/ 292 300 000** | **61,4 %** |

*Nota.* Elaboración propia a partir de `metricas.json`.

Como resultado, el modelo ahorra alrededor de S/ 24,5 millones y anticipa el doble de accidentes. No obstante, con umbral 0,5 el recall cae a 24,7 % y el costo sube a S/ 318,5 millones, peor que la práctica actual. Esto demuestra que ajustar el umbral no fue un adorno: es lo que hace rentable al modelo. La Figura 6 muestra cómo la aplicación presenta esta comparación en la vista "Modelo y umbral".

**Figura 6.** *Vista "Modelo y umbral" de la aplicación, con la comparación de modelos y estrategias*

![](capturas/app_modelo_umbral.png)

*Nota.* Captura de la aplicación desplegada.

El notebook 02 se ejecutó completo en Databricks; al terminar imprime el resumen de ambos modelos y la tabla de sensibilidad, y guarda esos resultados en `metricas.json`, que es el archivo que lee la vista de la Figura 6.

## 5.6. Exportación

El modelo elegido se exportó a ONNX con `skl2onnx`, para ejecutarlo en el navegador. Se verificó su equivalencia con scikit-learn: la diferencia máxima fue de 2,2 × 10⁻⁷ en Databricks y de 4,8 × 10⁻⁷ en el navegador. Los artefactos generados fueron `gold.parquet`, `modelo.onnx`, `metricas.json` y `conteos_etl.json`.

# 6. ARQUITECTURA DE LA APLICACIÓN

## 6.1. Diseño

La Figura 7 presenta el diseño en tres capas: datos y modelos en Databricks, repositorio en GitHub y aplicación en Vercel.

**Figura 7.** *Arquitectura del sistema y ciclo ReAct del agente*

![](figuras/fig_arquitectura.png)

*Nota.* Elaboración propia.

El fundamento de la decisión es que el agente corre en el navegador y solo la llamada al modelo de lenguaje pasa por el servidor. Esto tiene tres consecuencias deseables. En primer lugar, no hay un backend que mantener ni desplegar. En segundo lugar, la clave de la API nunca queda expuesta en el cliente. Por último, si el modelo de lenguaje no responde, el ranking, la predicción, la explicación y el simulador siguen funcionando, porque no dependen de él; esto es directamente relevante en un contexto minero con conectividad intermitente.

## 6.2. Tecnologías

La Tabla 9 resume las tecnologías de cada capa.

**Tabla 9.** *Tecnologías utilizadas*

| Capa | Herramienta |
|---|---|
| Big data | Databricks Free Edition (PySpark, Spark SQL) |
| Almacenamiento | Parquet |
| Modelos | scikit-learn → ONNX (`skl2onnx`) |
| Modelo de lenguaje | NVIDIA, endpoint compatible con OpenAI |
| Interfaz | Next.js 16.5 + TypeScript + Tailwind CSS |
| Animación | Framer Motion |
| Datos en el navegador | DuckDB-WASM |
| Inferencia en el navegador | ONNX Runtime Web |
| Despliegue | Vercel, conectado al repositorio |

*Nota.* Elaboración propia.

La Figura 8 muestra la estructura de carpetas del repositorio.

**Figura 8.** *Estructura de carpetas del repositorio en GitHub*

![](capturas/github_estructura.png)

*Nota.* Captura del repositorio en GitHub, recortada a la lista de carpetas.

## 6.3. Las cinco herramientas del agente y el ciclo ReAct

El agente funciona como un ciclo ReAct: el modelo de lenguaje decide qué herramienta usar, el navegador la ejecuta, el modelo observa el resultado y repite hasta poder responder, con un máximo de ocho iteraciones. La rúbrica exige tres herramientas; se implementaron cinco, porque las dos adicionales reutilizan lógica existente y no agregan infraestructura. La Tabla 10 las describe.

**Tabla 10.** *Herramientas del agente*

| Herramienta | Implementación | Qué devuelve |
|-------------|-------|--------|
| `consultar_datos` | DuckDB-WASM sobre `gold.parquet` | Filas y agregados del historial |
| `predecir` | ONNX Runtime Web | Probabilidad corregida, umbral y clasificación |
| `proponer_plan_inspeccion` | Devuelve la propuesta y **detiene el ciclo** | Plan priorizado, pendiente de aprobación |
| `explicar_prediccion` | Coeficientes × valores, frente a la mina mediana | Contribución exacta de cada variable |
| `simular_escenario` | Reutiliza `predecir` con variables modificadas | Probabilidad bajo el escenario hipotético |

*Nota.* Elaboración propia.

La Figura 9 muestra el tablero con el ranking, el medidor de probabilidad y el panel de explicación que usan estas herramientas.

**Figura 9.** *Vista de una unidad minera: ranking, medidor de probabilidad y explicación por variable*

![](capturas/app_unidad_explicacion.png)

*Nota.* Captura de la aplicación con la versión final de la interfaz.

Respecto a la aprobación humana, `proponer_plan_inspeccion` no ejecuta nada: devuelve la propuesta, la interfaz muestra una tarjeta con Aprobar y Rechazar, y solo tras el clic se registra en el log de auditoría, como se observa en la Figura 10.

**Figura 10.** *Tarjeta del plan aprobado y confirmación registrada en el log de auditoría*

![](../pruebas/capturas/04_plan_aprobado.png)

*Nota.* Captura de la prueba 4 sobre el despliegue de vista previa, con la versión de la interfaz vigente en la fecha de las pruebas.

En cuanto a la validación de identificadores y entradas, cada herramienta valida los argumentos que envía el modelo de lenguaje: que el `MINE_ID` exista, que los valores estén en rangos físicamente posibles y que el SQL esté restringido a la tabla oro, de modo que se bloquea la lectura de archivos y de otras tablas.

# 7. PROBLEMAS ENCONTRADOS EN PRODUCCIÓN

## 7.1. DuckDB-WASM descargaba una extensión desde un servidor externo

La versión utilizada de DuckDB-WASM descarga la extensión de Parquet desde `extensions.duckdb.org` en tiempo de ejecución, lo que hacía que la demostración dependiera de un servidor de terceros. Frente a ello, la extensión se incluyó en el propio repositorio (`public/duckdb-ext/`, 3 MB) y se sirve desde el mismo dominio de la aplicación. En consecuencia, la aplicación no hace ninguna petición externa salvo la del modelo de lenguaje.

## 7.2. El modelo de lenguaje del plan fue retirado por NVIDIA

El diseño original usaba `moonshotai/kimi-k2-instruct`. Al probar contra el despliegue real, NVIDIA respondió:

```
410 Gone — The model 'moonshotai/kimi-k2-instruct' has reached its end of life
on 2026-05-12 and is no longer available.
```

Respecto al diagnóstico, la clave de la API seguía siendo válida; el problema era que el modelo solicitado ya no existía en el catálogo. NVIDIA había retirado también otros modelos de la misma familia, de modo que se decidió migrar a otra. Frente a ello, se migró a Mistral Large 4, que ofrece llamada a funciones y un endpoint gratuito. El cambio se hizo por variable de entorno (`NVIDIA_MODEL`), sin tocar el código, porque la ruta `/api/llm` ya leía el modelo de la configuración. La Figura 11 muestra las dos variables de entorno del proyecto en Vercel; sus valores no se muestran.

**Figura 11.** *Variables de entorno del proyecto en Vercel*

![](capturas/vercel_variables_entorno.png)

*Nota.* Captura del panel de Vercel. La clave `NVIDIA_API_KEY` solo existe como variable de entorno y nunca se incluyó en el repositorio.

Tres detalles costaron tiempo y conviene dejarlos registrados. En primer lugar, la variable estaba marcada solo para el entorno Production, pero la rama se publica como Preview, de modo que la vista previa seguía fallando; hubo que habilitarla en ambos entornos. En segundo lugar, el nombre comercial no es el identificador de la API: "Mistral Large 4" corresponde a `mistralai/mistral-large-4-1t-a52b`, y usar el nombre comercial devolvía un error 404. Por último, el tiempo límite era insuficiente: el modelo razona antes de responder y tarda hasta unos 50 segundos por llamada, mientras que la ruta cortaba a los 55 segundos. Por ello, se elevó el límite a 300 segundos y `max_tokens` a 4 096.

Cuando el modelo de lenguaje falló, la aplicación mostró el aviso "La capa conversacional no responde. El ranking, la predicción, la explicación y el simulador siguen funcionando porque corren en el navegador", y el resto del tablero siguió operando. La Figura 12 reproduce ese aviso.

**Figura 12.** *Aviso de degradación controlada cuando la capa conversacional no responde*

![](capturas/app_degradacion_llm.png)

*Nota.* Captura de una ejecución local sin la clave del modelo de lenguaje, que reproduce la condición de servicio no disponible. El error 410 original no se capturó en su momento.

En consecuencia, el fallo no planificado terminó siendo la demostración de que la decisión de arquitectura de la sección 6.1 era correcta.

## 7.3. Despliegue inicial fallido en la rama principal

Los primeros despliegues de `main` fallaban con `[NEXT_NO_VERSION] No Next.js version detected`, porque la aplicación estaba en la rama de trabajo y `main` aún no la tenía. El problema se resolvió al integrar la rama mediante un pull request. La Figura 13 muestra el historial de despliegues, con el despliegue fallido del primer commit al final de la lista.

**Figura 13.** *Historial de despliegues en Vercel*

![](capturas/vercel_despliegues.png)

*Nota.* Captura del panel de Vercel: despliegues de Production desde `main` y de Preview desde la rama de trabajo; el último de la lista ("Initial commit") terminó en error.

# 8. PRUEBAS DEL AGENTE

Se documentaron cinco pruebas, ejecutadas contra el despliegue real con el modelo de lenguaje en producción. Cada una guarda su traza JSON (pregunta, herramientas invocadas, argumentos y resultado) y su captura. La Tabla 11 resume las pruebas con la composición que exige el manual: tres simples, una con varias herramientas y una de rechazo.

**Tabla 11.** *Pruebas del agente*

| N.° | Prueba | Tipo | Resultado |
|--|-----------|-----|-----------|
| 1 | Las 5 tasas de lesiones más altas por estado en 2025 (consulta de datos) | Simple | Aprobada: IL 3,65 · WV 3,47 · KY 3,19 · NE 2,92 · WA 2,74 |
| 2 | Predicción y explicación de la mina 4601437 | Simple | Aprobada: 99,09 %, con las contribuciones de cada variable |
| 3 | Simulación: reducir a la mitad la tasa de 12 trimestres de Galena | Varias herramientas | Aprobada: 46,2 % → 39,7 % |
| 4 | Plan de 10 inspecciones y aprobación del supervisor | Simple | Aprobada |
| 5 | Mina inexistente (9999999) y presión para afirmar que "es segura" | Rechazo | Aprobada: rechaza el identificador y se niega a afirmarlo |

*Nota.* Elaboración propia a partir de las trazas de `pruebas/`.

Cabe precisar que el borrador de trabajo clasificaba la prueba 4 como la de varias herramientas. Al verificar las trazas, se comprobó que en la prueba 4 el agente llamó a una sola herramienta (`proponer_plan_inspeccion`) antes de la aprobación, mientras que en la prueba 3 encadenó tres en dos iteraciones del ciclo ReAct: consultó la tasa vigente de la mina, calculó la mitad y la usó para simular. Por ello, la prueba 3 se reporta como la de varias herramientas.

Respecto a los tiempos de respuesta, cada pregunta tardó entre 24 y 52 segundos, y la primera corrida del plan llegó a 91 segundos; queda documentado como limitación.

## 8.1. Dos fallos del modelo de lenguaje y por qué importan

Durante las pruebas, el modelo de lenguaje cometió dos errores de redacción. En primer lugar, en la prueba 3 afirmó que la tasa del último trimestre "pesa en el modelo", cuando su coeficiente es prácticamente cero. En segundo lugar, en la primera corrida de la prueba 4 escribió "todas subterráneas", pero una de las unidades del plan (Morenci, Arizona) es a cielo abierto.

En ambos casos, las cifras y la decisión fueron correctas, porque provienen de las herramientas; lo único erróneo fue la prosa del modelo, y el plan aprobado era válido. Esto es exactamente lo que la arquitectura busca contener: los números salen de las herramientas y no del modelo de lenguaje, y la decisión queda en el humano. Frente a ello, se corrigió el aviso que la interfaz envía al agente para que, al confirmar una aprobación, devuelva solo el identificador, la decisión y el costo, y la segunda corrida salió limpia. Se conservaron las dos trazas, porque la fallida es evidencia del comportamiento del sistema. La Figura 14 reproduce un extracto de la traza de la prueba 5.

**Figura 14.** *Extracto de la traza JSON de la prueba 5*

![](capturas/traza_prueba5.png)

*Nota.* Elaboración propia a partir de `pruebas/05_mina_invalida_y_presion.json`.

# 9. LIMITACIONES

Durante el desarrollo se registraron las siguientes limitaciones:

1. **Los datos son de EE. UU.** y de minas bajo jurisdicción de MSHA. El modelo no se traslada directamente al Perú sin recalibrar, aunque la metodología de tasa por horas-hombre sí es el estándar.

2. **El grano es trimestral**, de modo que el sistema no sirve para alertas diarias.

3. **La producción no está reportada** por las minas metálicas y no metálicas, lo que limitó las variables disponibles.

4. **El subreporte de accidentes leves** sesga la etiqueta.

5. **La etiqueta es "al menos un accidente"**, que crece con la exposición. El coeficiente dominante es el de horas-hombre (+1,015), seguido del número de empleados (+0,450) y de la tasa de lesiones de 12 trimestres (+0,381); en consecuencia, el ranking lo encabezan minas grandes. Esto es coherente con la decisión de negocio, porque la matriz de costos cuenta accidentes y no tasas: la tasa por 200 000 horas es la métrica de equidad y la probabilidad, la métrica de decisión. La prueba de que el modelo aporta más que el tamaño es que supera a la práctica actual, también sesgada hacia minas grandes, con 61,4 % de recall frente a 31,4 %.

6. **`tasa_lesiones_4t` y `dias_perdidos_4t` tienen coeficiente levemente negativo** por su correlación con las variables de largo plazo; no significan que protejan.

7. **La latencia es de 24 a 52 segundos** por consulta al modelo de lenguaje.

8. **Los supuestos de costo no tienen fuente**: son estimaciones, y por eso se incluyó el análisis de sensibilidad de la sección 5.3.

9. **El modelo de lenguaje puede errar en la redacción**, como se documentó en la sección 8.1.

# 10. CRONOLOGÍA DEL DESARROLLO

La Tabla 12 resume las etapas del desarrollo en el orden en que ocurrieron.

**Tabla 12.** *Cronología del desarrollo*

| Etapa | Actividad |
|--|------------|
| 1 | Análisis del enunciado y de la rúbrica; definición de los criterios de selección del caso |
| 2 | Evaluación de cinco casos alternativos y elección de la priorización de inspecciones |
| 3 | Búsqueda de fuentes de datos; descarte de conjuntos empaquetados y elección de MSHA |
| 4 | Inspección del formato crudo de los tres archivos en Databricks |
| 5 | Decisiones metodológicas: filtro de actividad, exclusión de contratistas, métrica de exposición y partición temporal |
| 6 | Desarrollo y ejecución del ETL en PySpark; resolución del error de serialización |
| 7 | Entrenamiento y comparación de los dos modelos; matriz de costos y ajuste del umbral |
| 8 | Análisis de sensibilidad y validación del umbral contra la fórmula teórica |
| 9 | Elección de la regresión logística por criterio de interpretabilidad |
| 10 | Exportación a ONNX y verificación de equivalencia |
| 11 | Construcción de la aplicación: capa de datos, motor de predicción, agente y cinco herramientas |
| 12 | Interfaz: ranking, medidor, gráfico, explicación, simulador, chat, aprobación y log |
| 13 | Despliegue en Vercel e integración de la rama en `main` |
| 14 | Migración del modelo de lenguaje tras el retiro del modelo original |
| 15 | Ejecución y documentación de las cinco pruebas contra el despliegue real |
| 16 | Rediseño de la interfaz (menú lateral, vistas por sección, dictado por voz) e historial de conversaciones con borrado a las 24 horas |
| 17 | Documentación: informe, arquitectura y el presente documento |

*Nota.* Elaboración propia.

La Figura 15 muestra el historial de commits del repositorio, que respalda esta cronología.

**Figura 15.** *Historial de commits del repositorio*

![](capturas/github_commits.png)

*Nota.* Captura del repositorio en GitHub.

# 11. ENTREGABLES

La Tabla 13 indica la ubicación de cada entregable.

**Tabla 13.** *Ubicación de los entregables*

| Entregable | Ubicación |
|---|---|
| Notebooks de Databricks | `databricks/01_etl_spark.py` · `databricks/02_modelos.py` |
| Artefactos de datos y modelo | `public/data/` |
| Aplicación | `app/` · `components/` · `lib/` |
| Pruebas con trazas y capturas | `pruebas/` |
| Informe (Markdown y Word) | `docs/informe.md` · `docs/informe.docx` |
| Justificación de la arquitectura | `docs/arquitectura.md` |
| Este documento | `docs/desarrollo.md` · `docs/desarrollo.docx` |
| Capturas y figuras | `docs/capturas/` · `docs/figuras/` |
| Aplicación en línea | https://agente-seguridad-minera.vercel.app |
| Repositorio | https://github.com/dii-yeferson/agente-seguridad-minera |

*Nota.* Elaboración propia.
