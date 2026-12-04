# Databricks notebook source
# MAGIC %md
# MAGIC # 01 · ETL con PySpark — tabla oro a grano mina-trimestre
# MAGIC
# MAGIC **Fuente:** MSHA Open Government Data (Mine Safety and Health Administration, EE.UU.).
# MAGIC Se usan 3 archivos, todos delimitados por `|` con cabecera en la primera fila:
# MAGIC
# MAGIC | Archivo | Uso |
# MAGIC |---|---|
# MAGIC | `Accidents.txt` | lesiones y accidentes con días perdidos (numerador y etiqueta) |
# MAGIC | `MinesProdQuarterly.txt` | horas-hombre por trimestre (denominador de la tasa) |
# MAGIC | `Mines.txt` | atributos de la mina (tipo, commodity, estado) |
# MAGIC
# MAGIC **Decisiones metodológicas**
# MAGIC 1. Exposición = **horas-hombre** (`HOURS_WORKED`), no producción: las minas metálicas/no metálicas no reportan producción.
# MAGIC 2. Tasa de incidencia = lesiones / horas-hombre × 200,000.
# MAGIC 3. Mina **activa en un trimestre** = reportó horas-hombre > 0 en ese trimestre. No se usa `CURRENT_MINE_STATUS`
# MAGIC    porque es el estado *de hoy* y excluiría minas que operaron en el periodo y cerraron después (sesgo de supervivencia).
# MAGIC 4. Solo accidentes del **operador** (sin `CONTRACTOR_ID`): las horas de contratistas están en otro archivo, así
# MAGIC    numerador y denominador corresponden a la misma población.
# MAGIC 5. Etiqueta **hacia adelante**: features con información hasta el trimestre *t*; etiqueta = hubo accidente con días
# MAGIC    perdidos en *t+1*.
# MAGIC
# MAGIC **Salida:** `gold.parquet` + `conteos_etl.json` en `/Volumes/workspace/default/msha_raw/salida/`.

# COMMAND ----------

import json
import os
import shutil
import zipfile

from pyspark.sql import functions as F
from pyspark.sql.window import Window

RAW = "/Volumes/workspace/default/msha_raw"
EXTRAIDO = f"{RAW}/extraido"
SALIDA = f"{RAW}/salida"

ANIO_INICIO = 2016          # ~10 años de panel (las ventanas de 12 trimestres usan historia desde 2000)
FACTOR_TASA = 200_000       # estándar: 100 trabajadores × 40 h/semana × 50 semanas

# Códigos de DEGREE_INJURY_CD que cuentan como lesión registrable (grados 1 a 6 del formulario 7000-1).
# La celda de exploración imprime la tabla código → descripción para verificarlo.
GRADOS_LESION = ["01", "02", "03", "04", "05", "06"]
GRADO_FATAL = "01"

conteos = {}

def registrar(clave, valor):
    conteos[clave] = int(valor)
    print(f"{clave:<55} {int(valor):>14,}")

# COMMAND ----------

# MAGIC %md ## 1. Descomprimir los ZIP dentro del volumen

# COMMAND ----------

os.makedirs(EXTRAIDO, exist_ok=True)
os.makedirs(SALIDA, exist_ok=True)

for zip_nombre in ["Accidents.zip", "Mines.zip", "MinesProdQuarterly.zip"]:
    with zipfile.ZipFile(f"{RAW}/{zip_nombre}") as zf:
        for info in zf.infolist():
            destino = f"{EXTRAIDO}/{info.filename}"
            if os.path.exists(destino) and os.path.getsize(destino) == info.file_size:
                print(f"ya extraído: {info.filename}")
                continue
            with zf.open(info) as src, open(destino, "wb") as dst:
                shutil.copyfileobj(src, dst, length=16 * 1024 * 1024)
            print(f"extraído: {info.filename} ({info.file_size / 1e6:.1f} MB)")

# COMMAND ----------

# MAGIC %md ## 2. Lectura con Spark (`sep="|"`, cabecera, todo como texto y luego tipado explícito)

# COMMAND ----------

def leer(nombre):
    return (
        spark.read.format("csv")
        .option("sep", "|")
        .option("header", True)
        .option("quote", '"')
        .option("escape", '"')
        .option("multiLine", True)          # NARRATIVE y DIRECTIONS_TO_MINE pueden traer saltos de línea
        .option("encoding", "ISO-8859-1")
        .option("mode", "PERMISSIVE")
        .load(f"{EXTRAIDO}/{nombre}")
    )

acc_raw = leer("Accidents.txt")
prod_raw = leer("MinesProdQuarterly.txt")
mines_raw = leer("Mines.txt")

registrar("accidents_filas_crudas", acc_raw.count())
registrar("prod_trimestral_filas_crudas", prod_raw.count())
registrar("mines_filas_crudas", mines_raw.count())

# COMMAND ----------

# MAGIC %md ## 3. Limpieza y tipado

# COMMAND ----------

def texto(c):
    """Recorta espacios y convierte '', '?' en nulo."""
    v = F.trim(F.col(c))
    return F.when(v.isin("", "?"), None).otherwise(v)

# --- Producción / horas-hombre (grano subunidad-trimestre) ---
prod = prod_raw.select(
    texto("MINE_ID").alias("mine_id"),
    F.col("CAL_YR").cast("int").alias("anio"),
    F.col("CAL_QTR").cast("int").alias("trimestre"),
    F.col("AVG_EMPLOYEE_CNT").cast("double").alias("empleados"),
    F.col("HOURS_WORKED").cast("double").alias("horas"),
)
prod = prod.filter(
    F.col("mine_id").isNotNull()
    & F.col("anio").between(2000, 2100)
    & F.col("trimestre").between(1, 4)
    & (F.coalesce(F.col("horas"), F.lit(0.0)) >= 0)
    & (F.coalesce(F.col("empleados"), F.lit(0.0)) >= 0)
)
registrar("prod_filas_validas", prod.count())

# --- Accidentes ---
acc = acc_raw.select(
    texto("MINE_ID").alias("mine_id"),
    F.col("CAL_YR").cast("int").alias("anio"),
    F.col("CAL_QTR").cast("int").alias("trimestre"),
    texto("CONTRACTOR_ID").alias("contractor_id"),
    texto("DEGREE_INJURY_CD").alias("grado_cd"),
    texto("DEGREE_INJURY").alias("grado"),
    F.coalesce(F.col("DAYS_LOST").cast("double"), F.lit(0.0)).alias("dias_perdidos"),
    texto("COAL_METAL_IND").alias("coal_metal"),
)
acc = acc.filter(
    F.col("mine_id").isNotNull()
    & F.col("anio").between(2000, 2100)
    & F.col("trimestre").between(1, 4)
    & F.col("coal_metal").isin("C", "M")     # control de filas desplazadas por comillas mal cerradas
    & (F.col("dias_perdidos") >= 0)
)
registrar("accidents_filas_validas", acc.count())

# Exploración: verificación de los códigos de grado de lesión
display(acc.groupBy("grado_cd", "grado").count().orderBy("grado_cd"))

# COMMAND ----------

acc = acc.withColumn("es_contratista", F.col("contractor_id").isNotNull())
registrar("accidents_de_contratistas_excluidos", acc.filter("es_contratista").count())
acc_op = acc.filter(~F.col("es_contratista"))
registrar("accidents_del_operador", acc_op.count())

acc_op = (
    acc_op
    .withColumn("es_lesion", F.col("grado_cd").isin(GRADOS_LESION))
    # accidente con días perdidos: DAYS_LOST > 0, o fatalidad (no genera días perdidos pero es el peor caso)
    .withColumn("es_dp", (F.col("dias_perdidos") > 0) | (F.col("grado_cd") == GRADO_FATAL))
    .withColumn("q_idx", F.col("anio") * 4 + F.col("trimestre") - 1)
)
registrar("accidents_operador_lesiones_registrables", acc_op.filter("es_lesion").count())
registrar("accidents_operador_con_dias_perdidos", acc_op.filter("es_dp").count())

acc_q = acc_op.groupBy("mine_id", "q_idx").agg(
    F.sum(F.col("es_lesion").cast("int")).alias("lesiones"),
    F.sum(F.col("es_dp").cast("int")).alias("accidentes_dp"),
    F.sum(F.when(F.col("es_lesion"), F.col("dias_perdidos")).otherwise(0.0)).alias("dias_perdidos"),
)

# --- Minas (atributos) ---
mines = mines_raw.select(
    texto("MINE_ID").alias("mine_id"),
    texto("CURRENT_MINE_NAME").alias("nombre_mina"),
    texto("COAL_METAL_IND").alias("coal_metal"),
    texto("CURRENT_MINE_TYPE").alias("tipo_mina"),
    texto("CURRENT_MINE_STATUS").alias("estado_actual"),
    texto("STATE").alias("estado_eeuu"),
    texto("PRIMARY_CANVASS").alias("commodity"),
).filter(F.col("mine_id").isNotNull()).dropDuplicates(["mine_id"])
registrar("mines_minas_unicas", mines.count())

# COMMAND ----------

# MAGIC %md ## 4. Agregación a grano mina-trimestre y filtro de actividad

# COMMAND ----------

prod_q = (
    prod.withColumn("q_idx", F.col("anio") * 4 + F.col("trimestre") - 1)
    .groupBy("mine_id", "q_idx", "anio", "trimestre")
    .agg(
        F.sum(F.coalesce("horas", F.lit(0.0))).alias("horas_trabajadas"),
        F.sum(F.coalesce("empleados", F.lit(0.0))).alias("empleados_prom"),
    )
)
registrar("mina_trimestre_total", prod_q.count())

activas = prod_q.filter(F.col("horas_trabajadas") > 0)
registrar("mina_trimestre_activas_horas_mayor_0", activas.count())

panel = (
    activas.join(acc_q, ["mine_id", "q_idx"], "left")
    .fillna(0, subset=["lesiones", "accidentes_dp", "dias_perdidos"])
)

# Accidentes del operador que caen en trimestres sin horas reportadas (no se pueden normalizar)
sin_horas = acc_q.join(activas.select("mine_id", "q_idx"), ["mine_id", "q_idx"], "left_anti")
registrar("mina_trimestre_con_accidentes_sin_horas_descartados", sin_horas.count())

# COMMAND ----------

# MAGIC %md ## 5. Features con información hasta *t* (ventanas sobre el índice de trimestre, respetan huecos)

# COMMAND ----------

def ventana(n):
    return Window.partitionBy("mine_id").orderBy("q_idx").rangeBetween(-(n - 1), 0)

w4, w12 = ventana(4), ventana(12)

def tasa(num, den):
    return F.when(den > 0, num / den * FACTOR_TASA).otherwise(0.0)

panel = (
    panel
    .withColumn("tasa_lesiones", tasa(F.col("lesiones"), F.col("horas_trabajadas")))
    .withColumn("tasa_lesiones_4t", tasa(F.sum("lesiones").over(w4), F.sum("horas_trabajadas").over(w4)))
    .withColumn("tasa_lesiones_12t", tasa(F.sum("lesiones").over(w12), F.sum("horas_trabajadas").over(w12)))
    .withColumn("accidentes_dp_4t", F.sum("accidentes_dp").over(w4))
    .withColumn("tasa_dp_4t", tasa(F.sum("accidentes_dp").over(w4), F.sum("horas_trabajadas").over(w4)))
    .withColumn("dias_perdidos_4t", F.sum("dias_perdidos").over(w4))
)

# COMMAND ----------

# MAGIC %md ## 6. Último trimestre completo y etiqueta en *t+1*

# COMMAND ----------

# El último trimestre publicado suele estar incompleto (reportes tardíos). Se toma como "último completo" el más
# reciente cuya cantidad de minas activas sea al menos el 90% del promedio de los 4 trimestres anteriores.
cobertura = activas.groupBy("q_idx").count().toPandas().set_index("q_idx")["count"].sort_index()
max_acc_q = acc_op.agg(F.max("q_idx")).first()[0]
ultimo_q = None
for q in sorted(cobertura.index, reverse=True):
    previos = [cobertura.get(q - k) for k in range(1, 5)]
    if q <= max_acc_q and all(p is not None for p in previos) and cobertura[q] >= 0.9 * (sum(previos) / 4):
        ultimo_q = int(q)
        break

print("Minas activas por trimestre (últimos 8):")
for q in sorted(cobertura.index)[-8:]:
    print(f"  {q // 4}-T{q % 4 + 1}: {cobertura[q]:,}")
print(f"Último trimestre completo: {ultimo_q // 4}-T{ultimo_q % 4 + 1}")
conteos["ultimo_trimestre_completo"] = f"{ultimo_q // 4}-T{ultimo_q % 4 + 1}"

siguiente = acc_q.select(
    "mine_id",
    (F.col("q_idx") - 1).alias("q_idx"),
    F.col("accidentes_dp").alias("accidentes_dp_sig"),
)
panel = (
    panel.join(siguiente, ["mine_id", "q_idx"], "left")
    .withColumn(
        "etiqueta",
        F.when(F.col("q_idx") >= ultimo_q, F.lit(None).cast("int"))
        .otherwise((F.coalesce(F.col("accidentes_dp_sig"), F.lit(0)) > 0).cast("int")),
    )
    .drop("accidentes_dp_sig")
)

# COMMAND ----------

# MAGIC %md ## 7. Filtro de periodo, cruce con Mines y tabla oro

# COMMAND ----------

panel = panel.filter(F.col("q_idx").between(ANIO_INICIO * 4, ultimo_q))
registrar(f"mina_trimestre_periodo_{ANIO_INICIO}_a_ultimo", panel.count())

gold = (
    panel.join(mines, "mine_id", "inner")
    .withColumn("periodo", F.concat(F.col("anio").cast("string"), F.lit("-T"), F.col("trimestre").cast("string")))
    .withColumn("es_subterranea", (F.col("tipo_mina") == "Underground").cast("int"))
    .withColumn("es_carbon", (F.col("coal_metal") == "C").cast("int"))
    .withColumn("es_actual", (F.col("q_idx") == ultimo_q).cast("int"))
    .select(
        "mine_id", "nombre_mina", "estado_eeuu", "tipo_mina", "coal_metal", "commodity", "estado_actual",
        "anio", "trimestre", "periodo", "q_idx",
        "horas_trabajadas", "empleados_prom", "lesiones", "accidentes_dp", "dias_perdidos",
        "tasa_lesiones", "tasa_lesiones_4t", "tasa_lesiones_12t",
        "accidentes_dp_4t", "tasa_dp_4t", "dias_perdidos_4t",
        "es_subterranea", "es_carbon",
        "etiqueta", "es_actual",
    )
)

gold_pd = gold.toPandas().sort_values(["mine_id", "q_idx"]).reset_index(drop=True)
registrar("gold_filas_mina_trimestre", len(gold_pd))
registrar("gold_minas_distintas", gold_pd["mine_id"].nunique())
registrar("gold_filas_con_etiqueta", gold_pd["etiqueta"].notna().sum())
registrar("gold_filas_etiqueta_positiva", (gold_pd["etiqueta"] == 1).sum())
registrar("gold_minas_trimestre_actual", (gold_pd["es_actual"] == 1).sum())
registrar("gold_minas_actual_con_estado_Active_hoy",
          ((gold_pd["es_actual"] == 1) & (gold_pd["estado_actual"] == "Active")).sum())
conteos["gold_tasa_positivos"] = round(float(gold_pd["etiqueta"].mean()), 4)
print("Tasa de positivos (accidente con días perdidos en t+1):", conteos["gold_tasa_positivos"])

# COMMAND ----------

# MAGIC %md ## 8. Escritura

# COMMAND ----------

for c in gold_pd.select_dtypes("float64").columns:
    gold_pd[c] = gold_pd[c].astype("float32")
for c in ["anio", "trimestre", "q_idx", "lesiones", "accidentes_dp", "accidentes_dp_4t",
          "es_subterranea", "es_carbon", "es_actual"]:
    gold_pd[c] = gold_pd[c].astype("int32")
gold_pd["etiqueta"] = gold_pd["etiqueta"].astype("Int8")

# toPandas() en Databricks Serverless deja metadatos de Spark (p. ej. PlanMetrics) en .attrs y pandas intenta
# serializarlos como JSON al escribir el Parquet. Se limpian antes de escribir.
gold_pd.attrs = {}
for c in gold_pd.columns:
    gold_pd[c].attrs = {}

gold_pd.to_parquet(f"{SALIDA}/gold.parquet", index=False, compression="zstd")
with open(f"{SALIDA}/conteos_etl.json", "w") as f:
    json.dump(conteos, f, indent=2, ensure_ascii=False)

print(f"gold.parquet: {os.path.getsize(f'{SALIDA}/gold.parquet') / 1e6:.1f} MB")
print(json.dumps(conteos, indent=2, ensure_ascii=False))
display(gold.filter("es_actual = 1").orderBy(F.desc("tasa_lesiones_4t")).limit(20))
