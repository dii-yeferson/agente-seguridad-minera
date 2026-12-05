# Databricks notebook source
# MAGIC %md
# MAGIC # 02 · Modelos — comparación, matriz de costos, umbral y exportación a ONNX
# MAGIC
# MAGIC - **Pregunta de negocio:** ¿qué minas tendrán un accidente con días perdidos el próximo trimestre?
# MAGIC - **Modelos:** regresión logística (interpretable) vs. Random Forest (no lineal).
# MAGIC - **Split temporal** (no aleatorio): entrenamiento ≤ 2021 · validación 2022–2023 (elige el umbral) · prueba ≥ 2024.
# MAGIC - **Desbalance:** ~3% de positivos. Ambos modelos usan `class_weight="balanced"` y la exactitud NO se usa para
# MAGIC   comparar (un modelo que nunca predice accidente tendría 97% de exactitud). Se comparan ROC-AUC, PR-AUC, recall y costo.
# MAGIC - **Probabilidades:** el reponderado infla las probabilidades. Se corrigen al prior real del entrenamiento
# MAGIC   (p = p_w·π / (p_w·π + (1−p_w)(1−π))), una transformación monótona: no cambia el ranking, y el umbral y el costo
# MAGIC   esperado quedan en probabilidades interpretables. El navegador aplica la misma corrección.
# MAGIC - **Métrica de negocio:** costo esperado en soles con una matriz de costos; el umbral se elige minimizándolo.
# MAGIC - **Salida:** `modelo.onnx` + `metricas.json` en `/Volumes/workspace/default/msha_raw/salida/`.

# COMMAND ----------

# MAGIC %pip install -q skl2onnx onnxruntime

# COMMAND ----------

dbutils.library.restartPython()

# COMMAND ----------

import json
import os

import numpy as np
import onnxruntime as ort
import pandas as pd
from skl2onnx import convert_sklearn
from skl2onnx.common.data_types import FloatTensorType
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (average_precision_score, confusion_matrix, f1_score, precision_score,
                             recall_score, roc_auc_score)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

SALIDA = "/Volumes/workspace/default/msha_raw/salida"

# ---------------- Supuestos de la matriz de costos (en soles) ----------------
COSTO_INSPECCION = 5_000      # inspección de 1 unidad: 2 inspectores × 2 días, viáticos, traslado, informe
COSTO_ACCIDENTE = 120_000     # accidente con días perdidos: atención médica, días perdidos, investigación,
                              # paralización parcial y posible multa
EFICACIA_INSPECCION = 0.5     # fracción de accidentes que una inspección a tiempo logra evitar
# Costo por mina-trimestre según el resultado:
#   TP (se inspecciona y habría accidente) = inspección + accidente no evitado
#   FP (se inspecciona y no había riesgo)  = inspección
#   FN (no se inspecciona y hay accidente) = accidente completo
#   TN                                     = 0
C_TP = COSTO_INSPECCION + (1 - EFICACIA_INSPECCION) * COSTO_ACCIDENTE
C_FP = COSTO_INSPECCION
C_FN = COSTO_ACCIDENTE

FEATURES = [
    "horas_trabajadas", "empleados_prom", "tasa_lesiones", "tasa_lesiones_4t", "tasa_lesiones_12t",
    "accidentes_dp_4t", "tasa_dp_4t", "dias_perdidos_4t", "es_subterranea", "es_carbon",
]
# Variables continuas muy sesgadas: entran al modelo como log1p(x). El navegador aplica la misma transformación.
FEATURES_LOG = FEATURES[:8]

# COMMAND ----------

gold = pd.read_parquet(f"{SALIDA}/gold.parquet")
gold.attrs = {}   # por si el Parquet trae metadatos de pandas/Spark
lab = gold[gold["etiqueta"].notna()].copy()
lab["etiqueta"] = lab["etiqueta"].astype(int)

def preparar(df):
    X = df[FEATURES].astype("float64").copy()
    X[FEATURES_LOG] = np.log1p(X[FEATURES_LOG].clip(lower=0))
    return X.to_numpy(dtype=np.float32)

tr = lab[lab["anio"] <= 2021]
va = lab[lab["anio"].between(2022, 2023)]
te = lab[lab["anio"] >= 2024]
Xtr, ytr = preparar(tr), tr["etiqueta"].to_numpy()
Xva, yva = preparar(va), va["etiqueta"].to_numpy()
Xte, yte = preparar(te), te["etiqueta"].to_numpy()

split = {
    "entrenamiento": {"periodo": "2016–2021", "filas": len(tr), "tasa_positivos": round(float(ytr.mean()), 4)},
    "validacion": {"periodo": "2022–2023", "filas": len(va), "tasa_positivos": round(float(yva.mean()), 4)},
    "prueba": {"periodo": f"2024–{te['periodo'].max()}", "filas": len(te), "tasa_positivos": round(float(yte.mean()), 4)},
}
print(json.dumps(split, indent=2, ensure_ascii=False))

# COMMAND ----------

modelos = {
    "regresion_logistica": Pipeline([
        ("escala", StandardScaler()),
        ("modelo", LogisticRegression(max_iter=2000, class_weight="balanced")),
    ]),
    "random_forest": RandomForestClassifier(
        n_estimators=100, max_depth=8, min_samples_leaf=50, class_weight="balanced", n_jobs=-1, random_state=42,
    ),
}
for nombre, m in modelos.items():
    m.fit(Xtr, ytr)
    print("entrenado:", nombre)

PI = float(ytr.mean())   # prior real de positivos en entrenamiento

def corregir(p_w):
    """Lleva la probabilidad del modelo reponderado (prior efectivo 50%) al prior real π."""
    return p_w * PI / (p_w * PI + (1 - p_w) * (1 - PI))

def prob(m, X):
    return corregir(m.predict_proba(X)[:, 1])

# COMMAND ----------

# Con ~3% de positivos el umbral óptimo cae en valores bajos: rejilla fina hasta 0.20 y de 0.01 después
UMBRALES = np.unique(np.round(np.concatenate([np.arange(0.0, 0.2, 0.0025), np.arange(0.2, 1.0001, 0.01)]), 4))

def costo(y, pred):
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    return float(tp * C_TP + fp * C_FP + fn * C_FN), dict(tp=int(tp), fp=int(fp), fn=int(fn), tn=int(tn))

def evaluar(y, p, umbral):
    pred = (p >= umbral).astype(int)
    total, cm = costo(y, pred)
    return {
        "umbral": float(umbral),
        "precision": round(float(precision_score(y, pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y, pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y, pred, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y, p)), 4),
        "pr_auc": round(float(average_precision_score(y, p)), 4),
        "matriz_confusion": cm,
        "inspecciones": int(pred.sum()),
        "costo_total_soles": round(total),
        "costo_por_mina_trimestre_soles": round(total / len(y), 2),
    }

resultados, curvas, probs = {}, {}, {}
for nombre, m in modelos.items():
    pva, pte = prob(m, Xva), prob(m, Xte)
    probs[nombre] = (pva, pte)
    curva = []
    for u in UMBRALES:
        pred = (pva >= u).astype(int)
        c, _ = costo(yva, pred)
        curva.append({
            "umbral": float(u), "costo_soles": round(c),
            "precision": round(float(precision_score(yva, pred, zero_division=0)), 4),
            "recall": round(float(recall_score(yva, pred, zero_division=0)), 4),
        })
    u_opt = min(curva, key=lambda r: r["costo_soles"])["umbral"]
    curvas[nombre] = curva
    resultados[nombre] = {
        "umbral_optimo": u_opt,
        "validacion_umbral_0_5": evaluar(yva, pva, 0.5),
        "validacion_umbral_optimo": evaluar(yva, pva, u_opt),
        "prueba_umbral_0_5": evaluar(yte, pte, 0.5),
        "prueba_umbral_optimo": evaluar(yte, pte, u_opt),
    }

# Referencias de negocio en el periodo de prueba
def referencia(pred):
    total, cm = costo(yte, pred)
    return {"inspecciones": int(pred.sum()), "costo_total_soles": round(total),
            "recall": round(float(recall_score(yte, pred, zero_division=0)), 4), "matriz_confusion": cm}

referencias = {
    "no_inspeccionar_ninguna": referencia(np.zeros_like(yte)),
    "inspeccionar_todas": referencia(np.ones_like(yte)),
    # práctica actual descrita por el área: ir a donde hubo accidente con días perdidos el trimestre anterior
    "regla_trimestre_anterior": referencia((te["accidentes_dp"].to_numpy() > 0).astype(int)),
}

for nombre, r in resultados.items():
    v, p = r["validacion_umbral_optimo"], r["prueba_umbral_optimo"]
    print(f"{nombre:<22} umbral={r['umbral_optimo']:.2f}  AUC val={v['roc_auc']}  "
          f"costo val=S/ {v['costo_total_soles']:,}  costo prueba=S/ {p['costo_total_soles']:,}  "
          f"recall prueba={p['recall']}")
for k, r in referencias.items():
    print(f"{k:<26} costo prueba=S/ {r['costo_total_soles']:,}  inspecciones={r['inspecciones']:,}")

# COMMAND ----------

# MAGIC %md
# MAGIC ## Sensibilidad a los supuestos de costo
# MAGIC Los costos son **supuestos**, no datos. Se varía la razón costo accidente : costo inspección (10:1, 24:1, 50:1;
# MAGIC el caso base S/ 120,000 : S/ 5,000 es 24:1) y la eficacia de la inspección (30%, 50%, 70%). Para cada combinación
# MAGIC se recalcula el umbral óptimo en validación y se reporta el costo en prueba frente a las referencias de negocio.

# COMMAND ----------

def conteos_por_umbral(y, p):
    pred = p[None, :] >= UMBRALES[:, None]
    pos = (y == 1)[None, :]
    return (pred & pos).sum(1), (pred & ~pos).sum(1), (~pred & pos).sum(1)

def costos_supuesto(razon, eficacia):
    c_acc = razon * COSTO_INSPECCION
    return COSTO_INSPECCION + (1 - eficacia) * c_acc, COSTO_INSPECCION, c_acc   # TP, FP, FN

def costo_pred(y, pred, ctp, cfp, cfn):
    return float(((pred == 1) & (y == 1)).sum() * ctp + ((pred == 1) & (y == 0)).sum() * cfp
                 + ((pred == 0) & (y == 1)).sum() * cfn)

pred_regla = (te["accidentes_dp"].to_numpy() > 0).astype(int)
sensibilidad = []
for razon in [10, 24, 50]:
    for eficacia in [0.3, 0.5, 0.7]:
        ctp, cfp, cfn = costos_supuesto(razon, eficacia)
        fila = {"razon": f"{razon}:1", "costo_accidente_soles": cfn, "eficacia": eficacia,
                "caso_base": razon == 24 and eficacia == EFICACIA_INSPECCION,
                "prueba_inspeccionar_todas_soles": round(costo_pred(yte, np.ones_like(yte), ctp, cfp, cfn)),
                "prueba_regla_trimestre_anterior_soles": round(costo_pred(yte, pred_regla, ctp, cfp, cfn)),
                "prueba_no_inspeccionar_soles": round(costo_pred(yte, np.zeros_like(yte), ctp, cfp, cfn))}
        for nombre, (pva, pte) in probs.items():
            tp, fp, fn = conteos_por_umbral(yva, pva)
            i = int(np.argmin(tp * ctp + fp * cfp + fn * cfn))
            u = float(UMBRALES[i])
            pred = (pte >= u).astype(int)
            fila[nombre] = {"umbral": u,
                            "costo_validacion_soles": round(float(tp[i] * ctp + fp[i] * cfp + fn[i] * cfn)),
                            "costo_prueba_soles": round(costo_pred(yte, pred, ctp, cfp, cfn)),
                            "inspecciones_prueba": int(pred.sum()),
                            "recall_prueba": round(float(recall_score(yte, pred, zero_division=0)), 4)}
        fila["mejor_modelo_validacion"] = min(probs, key=lambda n: fila[n]["costo_validacion_soles"])
        sensibilidad.append(fila)

tabla_sens = pd.DataFrame([{
    "razon": f["razon"], "eficacia": f["eficacia"],
    "umbral_RL": f["regresion_logistica"]["umbral"], "costo_RL": f["regresion_logistica"]["costo_prueba_soles"],
    "umbral_RF": f["random_forest"]["umbral"], "costo_RF": f["random_forest"]["costo_prueba_soles"],
    "regla_actual": f["prueba_regla_trimestre_anterior_soles"], "todas": f["prueba_inspeccionar_todas_soles"],
    "mejor": f["mejor_modelo_validacion"]} for f in sensibilidad])
display(tabla_sens)

# COMMAND ----------

# MAGIC %md
# MAGIC ## Elección del modelo
# MAGIC
# MAGIC Resultado de la comparación: **empate técnico**. ROC-AUC 0.8977 (RL) vs 0.8980 (RF), PR-AUC 0.4037 vs 0.3999
# MAGIC (gana la logística) y costo en prueba S/ 292.30 M vs S/ 291.83 M (0.16 %, dentro del ruido). En la tabla de
# MAGIC sensibilidad el mejor modelo se alterna entre ambos según el escenario.
# MAGIC
# MAGIC Con rendimiento equivalente, el desempate es de negocio: **regresión logística**, porque es interpretable. El
# MAGIC supervisor debe justificar ante su jefatura por qué envía una inspección a una unidad, y los coeficientes
# MAGIC descomponen la predicción variable por variable (`explicar_prediccion`). El Random Forest queda como modelo comparado.
# MAGIC El umbral es el que minimiza el costo de la logística en validación; el periodo de prueba solo se reporta.

# COMMAND ----------

MODELO_ELEGIDO = "regresion_logistica"
ALTERNATIVO = "random_forest"

cv_eleg = resultados[MODELO_ELEGIDO]["validacion_umbral_optimo"]["costo_total_soles"]
cv_alt = resultados[ALTERNATIVO]["validacion_umbral_optimo"]["costo_total_soles"]
diferencia_costo_validacion = (cv_eleg - cv_alt) / cv_alt
print(f"Diferencia de costo en validación RL vs RF: {diferencia_costo_validacion:+.2%}")
print("Mejor modelo por escenario de sensibilidad:", [f["mejor_modelo_validacion"] for f in sensibilidad])

elegido = MODELO_ELEGIDO
modelo = modelos[elegido]
umbral = resultados[elegido]["umbral_optimo"]
print("Modelo elegido:", elegido, "· umbral:", umbral)

escala = modelo.named_steps["escala"]
clf = modelo.named_steps["modelo"]
importancias = dict(zip(FEATURES, np.round(clf.coef_[0], 4).tolist()))
tipo_importancia = "coeficiente estandarizado (signo = dirección del efecto)"
# Parámetros completos para descomponer la predicción en log-odds dentro del navegador
parametros_logistica = {
    "intercepto": float(clf.intercept_[0]),
    "coeficientes": dict(zip(FEATURES, clf.coef_[0].astype(float).tolist())),
    "media": dict(zip(FEATURES, escala.mean_.astype(float).tolist())),
    "escala": dict(zip(FEATURES, escala.scale_.astype(float).tolist())),
}

# Valores de referencia para explicar y rangos para validar entradas (sobre datos de entrenamiento, escala original)
crudo = tr[FEATURES].astype("float64")
referencia_mediana = crudo.median().round(4).to_dict()
rangos = {f: {"min": 0.0, "max": round(float(crudo[f].max()), 4),
              "p01": round(float(crudo[f].quantile(0.01)), 4), "p99": round(float(crudo[f].quantile(0.99)), 4)}
          for f in FEATURES}

# COMMAND ----------

# MAGIC %md ## Exportación a ONNX y verificación contra scikit-learn

# COMMAND ----------

final = modelo.named_steps["modelo"] if isinstance(modelo, Pipeline) else modelo
onx = convert_sklearn(
    modelo,
    initial_types=[("input", FloatTensorType([None, len(FEATURES)]))],
    options={id(final): {"zipmap": False}},
    target_opset={"": 15, "ai.onnx.ml": 3},
)
ruta_onnx = f"{SALIDA}/modelo.onnx"
with open(ruta_onnx, "wb") as f:
    f.write(onx.SerializeToString())

sess = ort.InferenceSession(ruta_onnx, providers=["CPUExecutionProvider"])
salidas = [o.name for o in sess.get_outputs()]
p_onnx = sess.run(None, {"input": Xte})[salidas.index("probabilities")][:, 1]
p_skl = modelo.predict_proba(Xte)[:, 1]
dif = float(np.abs(p_onnx - p_skl).max())
print(f"modelo.onnx: {os.path.getsize(ruta_onnx) / 1e6:.2f} MB · salidas={salidas} · dif. máx. ONNX vs sklearn={dif:.2e}")
assert dif < 1e-4, "ONNX no reproduce a scikit-learn"

# Casos de verificación para comprobar la inferencia en el navegador
muestra = te.sample(5, random_state=1)
casos = [{"mine_id": r["mine_id"], "periodo": r["periodo"],
          "features": {f: float(r[f]) for f in FEATURES},
          "probabilidad_sklearn": round(float(p), 6)}
         for (_, r), p in zip(muestra.iterrows(), prob(modelo, preparar(muestra)))]

# COMMAND ----------

metricas = {
    "modelo_elegido": elegido,
    "umbral": umbral,
    "criterio_eleccion": (
        f"empate técnico en métricas y costo (diferencia de costo en validación {abs(diferencia_costo_validacion):.2%}); "
        "desempate de negocio por interpretabilidad: "
        "la regresión logística permite justificar cada inspección con sus coeficientes"
    ),
    "diferencia_costo_validacion_vs_alternativo": round(float(diferencia_costo_validacion), 5),
    "parametros_logistica": parametros_logistica,
    "features": FEATURES,
    "features_log1p": FEATURES_LOG,
    "onnx": {"input": "input", "output_probabilidades": "probabilities", "columna_positiva": 1},
    "correccion_prior": {
        "pi_entrenamiento": PI,
        "formula": "p = p_w*pi / (p_w*pi + (1-p_w)*(1-pi)), p_w = salida del ONNX (entrenado con class_weight=balanced)",
    },
    "costos": {
        "costo_inspeccion_soles": COSTO_INSPECCION, "costo_accidente_soles": COSTO_ACCIDENTE,
        "eficacia_inspeccion": EFICACIA_INSPECCION,
        "matriz": {"TP": C_TP, "FP": C_FP, "FN": C_FN, "TN": 0},
    },
    "split": split,
    "modelos": resultados,
    "referencias_prueba": referencias,
    "curva_umbral_validacion": curvas,
    "sensibilidad_costos": sensibilidad,
    "importancias": {"tipo": tipo_importancia, "valores": importancias},
    "referencia_mediana": referencia_mediana,
    "rangos": rangos,
    "casos_verificacion": casos,
    "diferencia_onnx_sklearn": dif,
}
with open(f"{SALIDA}/metricas.json", "w") as f:
    json.dump(metricas, f, indent=2, ensure_ascii=False)

print(json.dumps({k: metricas[k] for k in ["modelo_elegido", "umbral", "split", "referencias_prueba"]},
                 indent=2, ensure_ascii=False))
print(tabla_sens.to_string(index=False))
print(json.dumps({n: {k: r[k] for k in ["umbral_optimo", "prueba_umbral_0_5", "prueba_umbral_optimo"]}
                  for n, r in resultados.items()}, indent=2, ensure_ascii=False))
