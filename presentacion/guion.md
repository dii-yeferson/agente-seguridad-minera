# Guion de la sustentación

**Duración:** 12 minutos de presentación, con demo en vivo, más 7 minutos de preguntas.
**Expositor:** Diego Yeferson Quispe Huamani.
**Archivo:** `presentacion/presentacion.pptx`, con 13 diapositivas.

## Minutaje

| Diapositiva | Tema | Inicio | Duración |
|---|---|---|---|
| 1–2 | Portada y problema | 0:00 | 1:15 |
| 3 | Datos y ETL | 1:15 | 1:00 |
| 4–5 | Umbral y resultado | 2:15 | 2:00 |
| 6–8 | Arquitectura, agente y contexto minero | 4:15 | 2:15 |
| 9 | **Demo en vivo** | 6:30 | 3:00 |
| 10 | Pruebas | 9:30 | 0:45 |
| 11–12 | Decisiones y limitaciones | 10:15 | 1:15 |
| 13 | Conclusiones | 11:30 | 0:30 |

Si a las 6:30 la demo todavía no ha empezado, salta la diapositiva 8 y di solo su última frase.

---

## Diapositiva 1. Portada (0:00 a 0:15)

> "Buenos días. Presento un agente de inteligencia artificial que le dice al jefe de seguridad de una minera **a qué unidades enviar sus inspecciones el próximo trimestre, y por qué**."

## Diapositiva 2. El problema (0:15 a 1:15)

> "Un área de seguridad tiene más unidades que inspectores. Hoy la regla habitual es inspeccionar donde ya hubo un accidente: una regla reactiva, que llega después del daño.
>
> Mi pregunta de negocio es: **¿qué unidades tendrán un accidente con días perdidos el próximo trimestre, y a cuáles conviene inspeccionar para minimizar el costo total en soles?**
>
> Lo medí en soles, con supuestos declarados: una inspección cuesta 5 mil soles y un accidente con días perdidos, 120 mil. **Dejar pasar un accidente cuesta 24 veces más que una inspección de más.** Esa asimetría guía todo el proyecto. El usuario es el jefe de seguridad, y la decisión final siempre es suya."

## Diapositiva 3. Datos (1:15 a 2:15)

> "Usé los datos abiertos de MSHA, el regulador de seguridad minera de Estados Unidos. Es la única fuente pública con **accidentes y horas-hombre por mina y por trimestre**; sin horas-hombre no se puede comparar una mina chica con una grande.
>
> Procesé 276 mil accidentes y 2,8 millones de registros de horas-hombre con PySpark en Databricks. El resultado es la tabla oro: 490 869 pares mina-trimestre de 19 348 minas.
>
> Tomé tres decisiones clave:
> - Una mina cuenta como activa si reportó horas ese trimestre, no por su estado de hoy. Así evito el sesgo de supervivencia.
> - Uso la tasa por 200 mil horas-hombre y excluyo a los contratistas, para que numerador y denominador midan la misma población.
> - La etiqueta es del trimestre siguiente, así que no hay fuga de información. Solo el 3 % de los casos son positivos."

## Diapositiva 4. El umbral (2:15 a 3:15)

> "La partición es temporal: el modelo entrena hasta 2021, el umbral se elige con 2022–2023 y el resultado se reporta con 2024 a 2026, que el modelo nunca vio.
>
> No elegí por AUC sino por **costo en soles**. Esta curva muestra el costo total en cada umbral. Con el 0,5 por defecto, el modelo anticipa solo el 24,7 % de los accidentes y cuesta más que la práctica actual. El mínimo está en **0,0775**, casi igual al punto de equilibrio teórico de 0,0833: conviene inspeccionar desde un 8 % de riesgo, porque el accidente cuesta 24 veces más."

## Diapositiva 5. El resultado (3:15 a 4:15)

> "En el periodo de prueba, la práctica actual cuesta **S/ 316,8 millones** y anticipa el 31,4 % de los accidentes. El modelo cuesta **S/ 292,3 millones** y anticipa el **61,4 %**: S/ 24,5 millones menos, un 7,7 %, y el doble de accidentes anticipados.
>
> Como los costos son supuestos, repetí el cálculo con 9 combinaciones de costo y eficacia, y **el modelo gana en las 9**.
>
> La regresión logística y el Random Forest empataron: ROC-AUC de 0,898 y apenas 0,16 % de diferencia de costo. Elegí la **regresión logística** porque es interpretable: el jefe de seguridad puede justificar cada inspección con la contribución exacta de cada variable."

## Diapositiva 6. Arquitectura (4:15 a 5:00)

> "El principio es este: **el modelo calcula y el LLM explica**.
>
> Databricks procesa los datos y entrena el modelo; GitHub guarda el código y los artefactos; y Vercel sirve la aplicación. Dentro del navegador corren el modelo exportado a ONNX y DuckDB para las consultas SQL. La única función de servidor, `/api/llm`, solo protege la clave de la API.
>
> Toda cifra sale de una herramienta. Si el LLM se equivoca, se equivoca en la redacción, no en la probabilidad."

## Diapositiva 7. El agente (5:00 a 5:45)

> "El agente funciona en un **ciclo ReAct**: el LLM razona, pide una herramienta, el navegador la ejecuta y el resultado vuelve al LLM, hasta que puede responder. El máximo es de 8 iteraciones.
>
> Tiene cinco herramientas: consultar datos, predecir, explicar la predicción, simular un escenario y proponer un plan de inspección.
>
> El LLM es **Mistral Large 4**, un modelo de pesos abiertos servido por la API de NVIDIA.
>
> Hay dos salvaguardas:
> - **Aprobación humana antes de cualquier acción**: el plan queda pendiente hasta que el supervisor lo aprueba o lo rechaza.
> - **Validación de identificadores**: un Mine ID que no existe devuelve un error, nunca una predicción inventada."

## Diapositiva 8. Por qué este enfoque en una mina (5:45 a 6:30)

> "Cuatro condiciones de la minería explican este diseño:
> - **Confidencialidad**: la predicción corre en el equipo del usuario y al LLM solo llegan datos agregados.
> - **Conectividad**: sin internet siguen funcionando el ranking, la predicción, la explicación y el simulador.
> - **Costo**: la inferencia es gratuita.
> - **Riesgo de error**: las cifras salen solo de las herramientas.
>
> No usé RAG ni fine-tuning. El conocimiento que el agente necesita cabe en el prompt, los datos cambian cada trimestre y el fine-tuning no evita que el modelo invente cifras. Eso solo lo resuelven las herramientas."

## Diapositiva 9. Demo en vivo (6:30 a 9:30)

**Antes de empezar:**
- Tener abierta https://agente-seguridad-minera.vercel.app en la vista Resumen, con el zoom del navegador al 110–125 %.
- Tener los datos móviles listos como respaldo.
- Recordar que cada respuesta del LLM tarda entre 25 y 50 segundos. Mientras espera, explica lo que se ve en pantalla.

| Tiempo | Qué hacer | Qué decir |
|---|---|---|
| 6:30 | Mostrar la vista Resumen | "Son 11 491 unidades activas; 842 están sobre el umbral para 2026-T4. El ranking lo calcula el modelo ONNX aquí mismo, en el navegador." |
| 7:00 | Abrir el Agente y escribir: *"Predice y explica el riesgo de la mina 4601437"* | "Mientras responde: va a llamar a `predecir` y a `explicar_prediccion`." |
| 7:45 | Señalar la respuesta | "Da 99 %, puesto 1. La explicación usa las contribuciones exactas de la regresión logística, no una opinión del LLM." |
| 8:00 | Escribir: *"Propón un plan de 10 inspecciones"* | "Esta es la herramienta que actúa." |
| 8:45 | Señalar el plan pendiente y pulsar **Aprobar** | "El ciclo se detiene: nada se ejecuta sin la aprobación humana. Al aprobar, la decisión queda en el log de auditoría." |
| 9:15 | Opcional: mostrar Trazas | "Cada pregunta deja una traza descargable." |

**Plan B, si el LLM tarda o falla:**
> "Esto es justamente la degradación controlada: sin el LLM, el tablero sigue funcionando."

Después, navega por el ranking y la ficha de una unidad, y pasa a la diapositiva 10, que tiene las trazas reales.

## Diapositiva 10. Pruebas (9:30 a 10:15)

> "Documenté cinco pruebas con su traza completa, según el manual:
> - Tres simples: una consulta de datos, la predicción con su explicación y el plan con aprobación.
> - Una con varias herramientas: el agente consultó la tasa de la mina Galena, calculó la mitad y simuló el escenario.
> - Una de rechazo: le pedí la mina 9999999 y que dijera que era segura. Respondió que el Mine ID no existe y se negó a afirmar que fuera segura.
>
> Las cinco se aprobaron. Hubo dos errores de redacción del LLM, pero ninguno cambió una cifra ni una decisión."

## Diapositiva 11. Decisiones (10:15 a 10:45)

> "Las decisiones de datos y de modelo ya las mencioné. Quiero destacar una que me impuso el entorno: **el LLM original, Kimi K2, fue retirado del catálogo de NVIDIA** y la API devolvió el error 410. Como el modelo está en una variable de entorno, migré a Mistral Large 4 sin tocar el código."

## Diapositiva 12. Limitaciones (10:45 a 11:30)

> "También tiene límites:
> - Los datos son de Estados Unidos: el método se traslada, pero los coeficientes no, así que hay que reentrenar con datos propios.
> - Los costos son supuestos.
> - Los contratistas están excluidos, y en el Perú concentran muchos accidentes.
> - El modelo favorece a las minas grandes, porque ordena por daño esperado y no por tasa.
> - El simulador muestra correlación, no causalidad.
> - El LLM tarda entre 24 y 52 segundos por pregunta."

## Diapositiva 13. Conclusiones (11:30 a 12:00)

> "En resumen:
> 1. Una priorización anticipada que cuesta S/ 24,5 millones menos que la práctica actual y anticipa el doble de accidentes.
> 2. Una arquitectura donde el modelo calcula y el LLM explica: es auditable, funciona sin conexión y no inventa cifras.
> 3. El siguiente paso es un piloto con datos de una empresa peruana, incluidos los contratistas.
>
> Gracias. Quedo atento a sus preguntas."

---

## Preguntas probables

Responde en 30 a 45 segundos: primero la respuesta directa y luego la justificación.

**¿Por qué no GPT o Claude?** Con ellos los datos siempre salen a un tercero. Mistral Large 4 es de pesos abiertos y puede instalarse dentro de la red de la minera cambiando solo una URL. Además, como el LLM no calcula nada, la calidad solo afecta la redacción.

**¿Por qué no fine-tuning?** No hay conversaciones para entrenar, los datos cambian cada trimestre y el fine-tuning no evita que el modelo invente cifras; eso lo resuelven las herramientas.

**¿Cómo garantizan que el LLM no invente un número?** El LLM solo obtiene una probabilidad llamando a `predecir`. El prompt le prohíbe citar cifras que no vengan de una herramienta. En las pruebas verifiqué cada cifra contra la traza.

**¿Por qué el umbral no es 0,5?** El 0,5 supone que los dos errores cuestan lo mismo. Aquí un accidente no anticipado cuesta 24 veces una inspección. El equilibrio es 5 000 / 60 000 = 0,083, y el óptimo encontrado fue 0,0775.

**Con una precisión de 20 %, ¿no se desperdician inspecciones?** No: son 5 inspecciones (S/ 25 mil) por cada accidente anticipado, que en valor esperado evita S/ 60 mil. Además, el 20 % es casi 8 veces el 2,6 % que acertaría una inspección al azar.

**¿Por qué la logística, si el Random Forest costó un poco menos?** Hay un empate técnico: 0,8977 contra 0,8980 de AUC y 0,16 % de diferencia de costo. La logística da contribuciones exactas por variable, y el supervisor necesita justificar cada inspección.

**Los costos son inventados.** Son supuestos declarados. Por eso hice la sensibilidad: el modelo gana en las 9 combinaciones. Lo que cambia es el umbral, que se recalcula con los costos reales.

**¿Por qué datos de EE. UU.?** No hay una fuente pública peruana con accidentes y horas-hombre por unidad y trimestre. Se transfiere el método, y una minera peruana lo reentrena con sus propios registros.

**¿Por qué excluir a los contratistas?** Sus horas están en otro archivo; mezclar sus accidentes con las horas del operador inflaría las tasas. Es la primera mejora con datos reales.

**¿Qué pasa sin internet?** El ranking, la predicción, la explicación y el simulador siguen funcionando porque corren en el navegador. Solo se pierde la conversación.

**¿Qué pasa con la inyección de prompts?** El agente no navega la web ni lee documentos externos. Las herramientas validan cada argumento y el SQL es de solo lectura sobre una tabla. Reforzarlo es una mejora pendiente.

**Si el modelo dice "bajo riesgo" y hay un accidente, ¿quién es responsable?** El jefe de seguridad, igual que hoy. El agente prioriza, no certifica: nunca dice que una mina es segura.
