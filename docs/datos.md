# Datos: origen, procesamiento y metodología

> Criterio 1 de la rúbrica: **procesa los datos a escala**. Este documento describe de dónde vienen los datos, cuántos registros hay antes y después de cada filtro, cómo se limpian y agregan, y cómo se calcula la tasa de incidencia por 200,000 horas‑hombre.
>
> Código: `databricks/01_etl_spark.py` (PySpark en Databricks Free Edition). Conteos: `conteos_etl.json`, generado por el mismo notebook.

---

## 1. Origen de los datos

### 1.1 Fuente

**MSHA Open Government Data**, publicada por la Mine Safety and Health Administration del Departamento de Trabajo de EE. UU.: <https://arlweb.msha.gov/opengovernmentdata/ogimsha.asp>. Son datos públicos del gobierno federal de EE. UU., de libre uso.

- **Fecha de descarga:** [PENDIENTE]
- **Cobertura usada:** 2000 – 2026‑T3. El panel analítico empieza en 2016; los años 2000–2015 solo alimentan las ventanas históricas de 12 trimestres.

### 1.2 Por qué esta fuente

El problema exige comparar el riesgo de minas de tamaños muy distintos, y para eso hace falta **accidentes y horas‑hombre por mina y por trimestre**: sin las horas no se puede calcular una tasa. MSHA es la única fuente pública con ese detalle y con más de 20 años de historia. No existe un equivalente abierto peruano a nivel de unidad minera. Las limitaciones de usar datos de EE. UU. se discuten en §8.

### 1.3 Archivos

| Archivo | Grano | Columnas usadas | Uso |
|---|---|---|---|
| `Accidents.txt` | un registro por accidente | `MINE_ID`, `CAL_YR`, `CAL_QTR`, `CONTRACTOR_ID`, `DEGREE_INJURY_CD`, `DEGREE_INJURY`, `DAYS_LOST`, `COAL_METAL_IND` | Numerador de las tasas y etiqueta |
| `MinesProdQuarterly.txt` | mina × subunidad × trimestre | `MINE_ID`, `CAL_YR`, `CAL_QTR`, `HOURS_WORKED`, `AVG_EMPLOYEE_CNT` | Denominador (exposición en horas‑hombre) |
| `Mines.txt` | una fila por mina | `MINE_ID`, `CURRENT_MINE_NAME`, `COAL_METAL_IND`, `CURRENT_MINE_TYPE`, `CURRENT_MINE_STATUS`, `STATE`, `PRIMARY_CANVASS` | Atributos descriptivos |

**Formato:** texto delimitado por `|`, cabecera en la primera fila, codificación ISO‑8859‑1. Los campos de texto libre (narrativa del accidente, indicaciones para llegar a la mina) pueden contener saltos de línea y comillas mal cerradas.

**Almacenamiento:** los ZIP originales se cargan a un volumen de Databricks (`/Volumes/workspace/default/msha_raw`). No se suben al repositorio (`*.zip` está en `.gitignore`).

---

## 2. Pipeline

```
 ZIP (volumen Databricks)
   │  1. extracción idempotente (no re‑extrae si el tamaño coincide)
   ▼
 Accidents.txt · MinesProdQuarterly.txt · Mines.txt
   │  2. lectura Spark: sep="|", header, multiLine, ISO‑8859‑1, todo como texto
   │  3. limpieza y tipado explícito
   ▼
 Accidentes del operador ─┐                     ┌─ Horas‑hombre por mina‑trimestre
   (grado de lesión,      │  4. agregación a    │    (suma de subunidades)
    días perdidos)        └──► mina‑trimestre ◄─┘    filtro: horas > 0
                                    │  5. tasas y ventanas móviles 4t / 12t
                                    │  6. etiqueta en t+1 y último trimestre completo
                                    │  7. periodo 2016+ y cruce con Mines
                                    ▼
                         gold.parquet  +  conteos_etl.json
```

Todo el procesamiento pesado (lectura, limpieza, uniones, agregaciones y funciones de ventana sobre millones de filas) se hace con **PySpark**. Solo la tabla oro final, ya agregada, se convierte a pandas para escribirla como Parquet.

---

## 3. Lectura y limpieza

### 3.1 Lectura

| Opción de Spark | Valor | Motivo |
|---|---|---|
| `sep` | `\|` | Delimitador de MSHA. |
| `header` | `true` | Nombres de columna en la primera fila. |
| `quote` / `escape` | `"` / `"` | Comillas dobles escapadas dentro de los textos. |
| `multiLine` | `true` | La narrativa y las indicaciones pueden traer saltos de línea. |
| `encoding` | `ISO-8859-1` | Codificación de los archivos de MSHA. |
| `mode` | `PERMISSIVE` | No aborta ante filas mal formadas; se filtran después con reglas explícitas. |
| Tipos | todo como texto | Se tipa después, columna por columna, para controlar los errores de conversión. |

### 3.2 Reglas de limpieza

**Comunes:** recorte de espacios; los valores `''` y `'?'` se convierten en nulo; `MINE_ID` no nulo; año entre 2000 y 2100; trimestre entre 1 y 4.

| Archivo | Regla adicional | Por qué |
|---|---|---|
| `MinesProdQuarterly` | Horas y empleados no negativos (los nulos cuentan como 0) | Valores negativos son errores de captura. |
| `Accidents` | `COAL_METAL_IND` ∈ {`C`, `M`} | **Control de filas desplazadas**: una comilla mal cerrada en la narrativa corre las columnas; si este indicador no es `C` o `M`, la fila está corrupta. |
| `Accidents` | `DAYS_LOST` no negativo (nulo = 0) | Errores de captura. |
| `Accidents` | Se excluyen los accidentes con `CONTRACTOR_ID` | Las horas de contratistas están en otro archivo: incluir sus accidentes sin sus horas inflaría la tasa. Numerador y denominador deben ser la misma población. |
| `Mines` | Una fila por `MINE_ID` | Evitar duplicar filas en el cruce. |

### 3.3 Definiciones de los eventos

| Concepto | Definición operativa | Uso |
|---|---|---|
| **Lesión registrable** | `DEGREE_INJURY_CD` entre `01` y `06` (formulario 7000‑1 de MSHA: fatalidad, incapacidad permanente, días fuera del trabajo, días de trabajo restringido, o atención médica sin días perdidos). Se excluyen los eventos sin lesión y las enfermedades ocupacionales. El notebook imprime la tabla código → descripción para verificarlo. | Numerador de la tasa de lesiones. |
| **Accidente con días perdidos** | `DAYS_LOST > 0` **o** fatalidad (`01`). Una fatalidad no registra días perdidos, pero es el peor desenlace posible y no puede quedar fuera. | Etiqueta y variables `accidentes_dp_*`. |
| **Días perdidos** | Suma de `DAYS_LOST` de las lesiones registrables. | Variable `dias_perdidos_4t`. |

---

## 4. Agregación a grano mina‑trimestre

1. **Índice de trimestre** continuo: `q_idx = año × 4 + trimestre − 1`. Permite restar trimestres y definir ventanas sin errores en el cambio de año (2023‑T4 → 2024‑T1 son índices consecutivos).
2. **Horas‑hombre:** `MinesProdQuarterly` trae una fila por subunidad (p. ej., mina subterránea, planta, taller). Se **suman** las horas y los empleados de todas las subunidades de la mina en el trimestre.
3. **Mina activa en un trimestre = horas‑hombre > 0** en ese trimestre. Solo las mina‑trimestres activas entran al panel.
4. **Accidentes:** se cuentan por mina‑trimestre las lesiones registrables, los accidentes con días perdidos y los días perdidos, y se unen al panel con un *left join* (sin accidentes = 0).
5. Los accidentes que caen en mina‑trimestres **sin horas reportadas** se descartan: no se pueden normalizar. Su número se registra (§7).

### 4.1 Por qué "activa" se define con horas y no con el estado de la mina

`Mines.txt` trae el estado **actual** de cada mina (`CURRENT_MINE_STATUS`), no el que tenía en cada trimestre. Filtrar por "Active" eliminaría del pasado a todas las minas que operaron y después cerraron: un **sesgo de supervivencia**, porque las minas que cierran pueden tener un perfil de riesgo distinto.

**Evidencia:** en el último trimestre completo (2026‑T3), **11,491** minas reportaron horas‑hombre, pero solo **6,465** figuran hoy como "Active". Un filtro por estado actual habría descartado el **44 %** de las minas que sí operaron.

---

## 5. Metodología de la tasa por 200,000 horas‑hombre

### 5.1 Fórmula

$$\text{tasa de incidencia} = \frac{\text{número de lesiones}}{\text{horas‑hombre trabajadas}} \times 200{,}000$$

### 5.2 Por qué 200,000

200,000 horas equivalen a **100 trabajadores a tiempo completo durante un año**: 100 trabajadores × 40 horas por semana × 50 semanas. La tasa se lee como "lesiones por cada 100 trabajadores al año". Es la base estándar que usan MSHA y OSHA en EE. UU., lo que permite comparar con las estadísticas oficiales. En el Perú, los indicadores del sector (índice de frecuencia) usan otra base, 1,000,000 de horas‑hombre; la conversión es directa: multiplicar por 5.

### 5.3 Por qué horas‑hombre y no producción ni número de trabajadores

- **No producción:** las minas metálicas y no metálicas no reportan producción en este conjunto, y las toneladas no miden exposición al riesgo de las personas.
- **No número de trabajadores:** dos minas con la misma plantilla pueden trabajar muy distintas horas (turnos, paradas, estacionalidad). Las horas‑hombre miden la **exposición real**.

### 5.4 Ejemplo

| Mina | Lesiones en el trimestre | Horas‑hombre | Tasa |
|---|---|---|---|
| A (grande) | 6 | 600,000 | 6 / 600,000 × 200,000 = **2.0** |
| B (pequeña) | 1 | 25,000 | 1 / 25,000 × 200,000 = **8.0** |

La mina A tiene 6 veces más lesiones, pero la B tiene **4 veces más riesgo por hora trabajada**. Sin la normalización, una inspección priorizada por número de lesiones iría siempre a las minas grandes.

### 5.5 Tasas móviles: cociente de sumas, no promedio de tasas

Las tasas de varios trimestres (`tasa_lesiones_4t`, `tasa_lesiones_12t`, `tasa_dp_4t`) se calculan como **suma de lesiones / suma de horas × 200,000** dentro de la ventana, **no** como el promedio de las tasas trimestrales.

Ejemplo: una mina con 1 lesión en un trimestre de 10,000 horas (tasa 20.0) y 0 lesiones en un trimestre de 190,000 horas (tasa 0). El promedio de tasas daría 10.0; el cociente de sumas da 1 / 200,000 × 200,000 = **1.0**. El promedio de tasas le da el mismo peso a un trimestre casi inactivo que a uno de operación plena y exagera el ruido de los periodos con pocas horas. La misma regla se indica al agente para las consultas SQL sobre el historial.

### 5.6 Ventanas que respetan los huecos

Las ventanas se definen sobre `q_idx` con `rangeBetween` (no sobre el número de filas): la ventana de 4 trimestres de 2024‑T1 cubre exactamente 2023‑T2 a 2024‑T1, aunque la mina no haya operado en alguno de ellos. Una ventana por filas tomaría los "4 últimos trimestres con actividad", que podrían abarcar varios años.

### 5.7 Variables resultantes

| Variable | Ventana | Definición |
|---|---|---|
| `tasa_lesiones` | trimestre *t* | lesiones / horas × 200,000 |
| `tasa_lesiones_4t` | *t−3* … *t* | Σ lesiones / Σ horas × 200,000 |
| `tasa_lesiones_12t` | *t−11* … *t* | Σ lesiones / Σ horas × 200,000 |
| `accidentes_dp_4t` | *t−3* … *t* | Σ accidentes con días perdidos |
| `tasa_dp_4t` | *t−3* … *t* | Σ accidentes con días perdidos / Σ horas × 200,000 |
| `dias_perdidos_4t` | *t−3* … *t* | Σ días perdidos |

Todas usan solo información **hasta el trimestre *t***.

---

## 6. Etiqueta y periodo

### 6.1 Etiqueta hacia adelante

`etiqueta = 1` si la mina tuvo **al menos un accidente con días perdidos (o fatal) en el trimestre *t+1***; 0 si no. Las variables usan información hasta *t* y la etiqueta mira a *t+1*, así que no hay fuga de información del futuro.

### 6.2 Último trimestre completo

MSHA publica con rezago: el trimestre más reciente suele estar incompleto porque llegan reportes tardíos. El notebook define como **último trimestre completo** el más reciente que (a) tiene al menos el 90 % de las minas activas del promedio de los 4 trimestres anteriores y (b) no es posterior al último trimestre con accidentes registrados.

**Resultado: 2026‑T3.** Ese trimestre no tiene etiqueta (su *t+1* aún no existe): sus 11,491 filas son las minas que el modelo puntúa para **2026‑T4**.

### 6.3 Periodo del panel

El panel analítico va de **2016 a 2026‑T3**, unos 10 años. Los datos desde 2000 se leen para que las ventanas de 12 trimestres de 2016 tengan historia completa.

### 6.4 Cruce con `Mines`

Se hace un *inner join* por `MINE_ID` para añadir nombre, tipo, carbón/metal, commodity y estado. Se derivan `es_subterranea` (tipo = Underground) y `es_carbon` (indicador = C).

---

## 7. Registros antes y después de cada paso

Fuente: `conteos_etl.json`. `[PENDIENTE: completar las filas marcadas con los valores de conteos_etl.json]`

| # | Paso | Clave en `conteos_etl.json` | Registros |
|---|---|---|---|
| 1 | Accidentes crudos | `accidents_filas_crudas` | [PENDIENTE] |
| 2 | Accidentes válidos tras limpieza | `accidents_filas_validas` | [PENDIENTE] |
| 3 | — excluidos por ser de contratistas | `accidents_de_contratistas_excluidos` | [PENDIENTE] |
| 4 | Accidentes del operador | `accidents_del_operador` | [PENDIENTE] |
| 5 | — de ellos, lesiones registrables | `accidents_operador_lesiones_registrables` | [PENDIENTE] |
| 6 | — de ellos, con días perdidos o fatales | `accidents_operador_con_dias_perdidos` | [PENDIENTE] |
| 7 | Producción trimestral, filas crudas | `prod_trimestral_filas_crudas` | [PENDIENTE] |
| 8 | Producción trimestral, filas válidas | `prod_filas_validas` | [PENDIENTE] |
| 9 | Minas, filas crudas / únicas | `mines_filas_crudas` / `mines_minas_unicas` | [PENDIENTE] / [PENDIENTE] |
| 10 | Mina‑trimestres (2000 en adelante) | `mina_trimestre_total` | [PENDIENTE] |
| 11 | — activos (horas > 0) | `mina_trimestre_activas_horas_mayor_0` | [PENDIENTE] |
| 12 | Mina‑trimestres con accidentes y sin horas (descartados) | `mina_trimestre_con_accidentes_sin_horas_descartados` | [PENDIENTE] |
| 13 | Panel 2016 – 2026‑T3 antes del cruce con `Mines` | `mina_trimestre_periodo_2016_a_ultimo` | [PENDIENTE] |
| 14 | **Tabla oro: mina‑trimestres** | `gold_filas_mina_trimestre` | **490,869** |
| 15 | Minas distintas | `gold_minas_distintas` | 19,348 |
| 16 | Filas con etiqueta (2016 – 2026‑T2) | `gold_filas_con_etiqueta` | 479,378 |
| 17 | — positivas | `gold_filas_etiqueta_positiva` | 14,533 (**3.03 %**) |
| 18 | Minas del trimestre actual (2026‑T3, se puntúan) | `gold_minas_trimestre_actual` | 11,491 |
| 19 | — con estado "Active" hoy | `gold_minas_actual_con_estado_Active_hoy` | 6,465 |

Control de consistencia: 490,869 filas − 479,378 con etiqueta = **11,491**, exactamente las minas del último trimestre, que son las únicas sin etiqueta.

### 7.1 Partición para el modelado

| Conjunto | Periodo | Filas | Positivas¹ | Tasa |
|---|---|---|---|---|
| Entrenamiento | 2016–2021 | 276,389 | 8,844 | 3.20 % |
| Validación | 2022–2023 | 90,184 | 2,714 | 3.01 % |
| Prueba | 2024 – 2026‑T2 | 112,805 | 2,975 | 2.64 % |
| **Total con etiqueta** | | **479,378** | **14,533** | **3.03 %** |

¹ Derivado de las tasas reportadas por `02_modelos.py`; la suma coincide exactamente con las 14,533 positivas de la tabla oro.

La tasa de positivos baja con el tiempo (3.20 % → 2.64 %). Puede reflejar una mejora en la accidentabilidad o reportes aún incompletos de los trimestres más recientes. En cualquier caso, es una razón más para usar un split temporal: un split aleatorio ocultaría esa deriva.

---

## 8. Tabla oro: diccionario de datos

`gold.parquet` (compresión zstd), una fila por mina‑trimestre activo. Es la tabla que consulta el agente con DuckDB‑WASM.

| Columna | Tipo | Descripción |
|---|---|---|
| `mine_id` | texto | Identificador MSHA de 7 dígitos |
| `nombre_mina` | texto | Nombre actual de la mina |
| `estado_eeuu` | texto | Estado de EE. UU. (2 letras) |
| `tipo_mina` | texto | Surface / Underground / Facility |
| `coal_metal` | texto | C = carbón, M = metálica / no metálica |
| `commodity` | texto | Mineral principal |
| `estado_actual` | texto | Estado de la mina hoy (solo descriptivo; **no** se usa para filtrar) |
| `anio`, `trimestre`, `periodo`, `q_idx` | entero / texto | Tiempo; `periodo` con formato `2024-T3` |
| `horas_trabajadas` | real | Horas‑hombre del trimestre (suma de subunidades) |
| `empleados_prom` | real | Empleados promedio (suma de subunidades) |
| `lesiones` | entero | Lesiones registrables del operador en el trimestre |
| `accidentes_dp` | entero | Accidentes con días perdidos o fatales en el trimestre |
| `dias_perdidos` | real | Días perdidos en el trimestre |
| `tasa_lesiones`, `tasa_lesiones_4t`, `tasa_lesiones_12t` | real | Tasas por 200,000 horas‑hombre (§5) |
| `accidentes_dp_4t`, `tasa_dp_4t`, `dias_perdidos_4t` | entero / real | Acumulados de 4 trimestres (§5.7) |
| `es_subterranea`, `es_carbon` | entero 0/1 | Indicadores |
| `etiqueta` | entero 0/1, nulo | Accidente con días perdidos en *t+1*; nulo en el último trimestre |
| `es_actual` | entero 0/1 | 1 = último trimestre completo (2026‑T3) |

---

## 9. Calidad y limitaciones de los datos

| Aspecto | Situación | Tratamiento |
|---|---|---|
| Filas corruptas por comillas mal cerradas | Presentes en `Accidents.txt` por la narrativa libre | Lectura `multiLine` + control `COAL_METAL_IND ∈ {C, M}` |
| Reporte tardío | El último trimestre publicado suele estar incompleto | Regla del 90 % para fijar el último trimestre completo |
| Accidentes sin horas reportadas | No se pueden normalizar | Se descartan y se cuentan (paso 12) |
| Contratistas | Sus horas están en otro archivo | Se excluyen sus accidentes; **limitación**: en la minería peruana los contratistas concentran una parte muy relevante de los accidentes |
| Subregistro | El dato refleja lo reportado a MSHA | No corregible con estos datos; se declara |
| Estado actual de la mina | No es histórico | No se usa para filtrar (§4.1) |
| Origen estadounidense | Otra regulación, cultura de reporte y mezcla de minerales | Se transfiere el **método**, no los coeficientes; en producción se reentrena con los registros de la empresa (DS 024‑2016‑EM) |

---

## 10. Reproducibilidad

1. Descargar `Accidents.zip`, `Mines.zip` y `MinesProdQuarterly.zip` desde MSHA Open Government Data.
2. Subirlos al volumen `/Volumes/workspace/default/msha_raw` de un workspace de Databricks (sirve la edición gratuita).
3. Ejecutar `databricks/01_etl_spark.py` completo. La extracción es idempotente. El notebook imprime cada conteo de §7 y escribe `salida/gold.parquet` y `salida/conteos_etl.json`.
4. Ejecutar `databricks/02_modelos.py` para entrenar, elegir el umbral y exportar `modelo.onnx` y `metricas.json`.
5. Copiar `gold.parquet`, `modelo.onnx`, `metricas.json` y `conteos_etl.json` a `public/data/` de la aplicación.
