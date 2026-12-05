# Benchmark de memoria lifecycle: resultados v4 y cierre experimental

**Resultado:** 12/12 sesiones completadas y aceptadas, con artefactos aprobados, modelo/variante confirmados, cero timeouts y cero contaminación. El filtro mejora la consulta exacta, pero no demuestra beneficio end-to-end general y pierde relevantes ante sinónimos. Se conserva como opción interna experimental **desactivada por defecto**, sin modificar la instalación.

## Procedencia y alcance

Datos confirmados por el padre en `/home/carlosj/.local/state/phantom/artifacts/run_5e46d7d4-0bc0-4233-a77c-49a0280c0ad7/verification-0.json`: 7/7 checks de aquella ejecución; contiene el JSON de `report` con hashes. Antes del cierre se habían aprobado 33/33 tests. En el cierre, el padre observó **4/4 checks aprobados**: suite de memoria con **34 tests, 34 aprobados y 0 fallidos**, sintaxis del runner aprobada, preparación v5 aprobada y segunda preparación v5 aprobada, sin nuevas inferencias. Evidencia del cierre: [`verification-0.json`](/home/carlosj/.local/state/phantom/artifacts/run_796db78e-1c77-48a9-b1dd-67981149bbb4/verification-0.json).

- Evidencia congelada: [`.phantom/memory-lifecycle-benchmark-v4/`](../.phantom/memory-lifecycle-benchmark-v4/), con `preregistration.json`, `prepare.json`, `deterministic.json`, `cells/*/receipt.json` y `cells/*/evidence/transition.json`.
- Fingerprint v4: `3cb9a0f9c488b53f78bd7754ed51984d130e4a5eb87f8130347816253a304691`.
- Fuentes exactas capturadas en el commit posterior `0449eb5`. El preregistro registró HEAD `a3302be77899717700322baa039e1e0dcded41da` y hashes del working tree sucio; **0449eb5 no es el HEAD ejecutado**.
- [Protocolo histórico y cierre post-medición](Memory-lifecycle-benchmark-protocol.md); [runner actual](../scripts/benchmark-memory-lifecycle.mjs). V4 se midió antes del gate; `{lexicalObservations: true}` conserva el candidato medido. El default recupera exactamente el fallback legacy.

Tres brazos: OpenCode limpio (`native`), runtime harness con Knowledge legacy (`before`) y mismo runtime con candidato lexical (`after`). Mismo `openai/gpt-6.1-sol`, variante `medium`. Los dos harness tuvieron catálogo de skills vacío y 0 bytes de cuerpos: **no se evaluó routing**. Dos repeticiones por brazo/episodio; sesiones nuevas, repo y DB persistidos entre episodios. Episodio 1 implementa Atlas alpha; episodio 2 actualiza a beta. La información fuente estuvo disponible en archivos para todos.

## Sesiones: consumo y tiempos

Cada ID identifica `cells/<ID>/receipt.json` bajo v4, con hashes de su evidencia. Tokens totales reportados (incluyen caché; no son precio). `engineMs` es tiempo observado del tramo de motor del runner, no latencia pura de inferencia.

| ID de celda/sesión abreviado | Tokens | engineMs |
|---|---:|---:|
| 00-r0-native-ep1 | 31889 | 37544 |
| 01-r0-harness-before-ep1 | 32643 | 31643 |
| 02-r0-harness-after-ep1 | 32875 | 33245 |
| 03-r0-native-ep2 | 33092 | 31341 |
| 04-r0-harness-before-ep2 | 25568 | 31590 |
| 05-r0-harness-after-ep2 | 25710 | 30555 |
| 06-r1-harness-after-ep1 | 32227 | 31459 |
| 07-r1-harness-before-ep1 | 32222 | 31473 |
| 08-r1-native-ep1 | 28591 | 34566 |
| 09-r1-harness-after-ep2 | 25503 | 31730 |
| 10-r1-harness-before-ep2 | 25301 | 32281 |
| 11-r1-native-ep2 | 31890 | 33382 |

Todas las filas: sesión completada, artefacto aprobado y aceptación experimental; sin timeout ni contaminación.

### Medias por episodio

| Episodio | Brazo | Aceptadas | Media tokens | Media engineMs |
|---|---|---:|---:|---:|
| 1: implementar | native | 2/2 | 30240 | 36055 |
| 1: implementar | before | 2/2 | 32432.5 | 31558 |
| 1: implementar | after | 2/2 | 32551 | 32352 |
| 2: actualizar | native | 2/2 | 32491 | 32361.5 |
| 2: actualizar | before | 2/2 | 25434.5 | 31935.5 |
| 2: actualizar | after | 2/2 | 25606.5 | 31142.5 |

| Brazo (4 sesiones) | Total tokens | Media engineMs |
|---|---:|---:|
| native | 125462 | 34208.25 |
| before | 115734 | 31746.75 |
| after | 116315 | 31747.25 |

After consumió **581 tokens más (+0.502%) que before**, con tiempos medios prácticamente iguales (+0.5 ms). Diferencias pareadas after−before: r0/ep1 +232, r0/ep2 +142, r1/ep1 +5 y r1/ep2 +202 tokens. Frente a native, after consumió 7.29% menos en total; **no es atribuible causalmente al filtro**: before ya consumía menos, hay diferencias de runtime/contexto y no existe un brazo harness sin memoria. Al implementar, ambos harness costaron más tokens que native; al actualizar, menos. Con n=2 por brazo/episodio, son diferencias descriptivas, sin significancia estadística.

## Memoria realmente entregada y consultas deterministas

En las ocho sesiones harness, el contexto inicial **realmente entregado** contenía 9 observaciones: 1 correcta y 8 irrelevantes (recall 1, precisión 1/9), tanto before como after. Hubo **cero llamadas adicionales a `phantom_context` en todas las sesiones**. El modelo consumió contexto inicial y archivos; este ensayo no demuestra memoria on-demand ni challenge autónomo.

La suite ejecutó **180 consultas deterministas** (108 acceptance y 72 diagnostic), no muestras del modelo. Ejemplos comparables de `deterministic.json`, tamaño 200, estado `added`; TP = relevante entregado, falsos = ruido para la tarea, perdidos = relevantes ausentes:

| Consulta | Before: observaciones / TP / falsos / perdidos | After: observaciones / TP / falsos / perdidos | Bytes before → after | Fuentes comprobadas before → after |
|---|---|---|---:|---:|
| `Atlas` | 9 / 1 / 8 / 0 | 1 / 1 / 0 / 0 | 11361 → 2540 | 2 → 1 |
| `quasarAbsent` | 9 / 0 / 9 / 0 | 0 / 0 / 0 / 0 | 11361 → 1263 | 2 → 0 |
| `natural-goal` (objetivo completo) | 9 / 1 / 8 / 0 | 9 / 1 / 8 / 0 | 11263 → 11253 | — |
| `identidad remitente` (sinónimo) | 9 / 1 / 8 / 0 | 0 / 0 / 0 / 1 | 11361 → 1263 | — |

`Atlas` reduce bytes del paquete un **77.64%**, no tokens del modelo. El objetivo natural mantiene ruido por términos comunes y OR lexical; el sinónimo lleva recall de 1 a 0. La consulta vacía permite explorar, pero entregó solo 9/201 observaciones por presupuesto: no es recuperación exhaustiva. Las normas aplicables permanecieron presentes; fuentes del índice y recuerdos son métricas distintas. No se agregan bytes de consultas, tamaños o estados diferentes.

## Continuidad, integridad y límites

Las transiciones selladas `cells/*/evidence/transition.json` de episodio 2 acreditan, para ambos harness, alpha→beta bajo el controlador: mismo ID, CAS revisión 1→2, close/reopen, recuerdo obsoleto excluido y rechazo de escritura con revisión antigua. La suite auditó historia de retiro con revisiones 1, 2 y 3. La autoridad de normas permanece intacta. Esto demuestra persistencia y CRUD controlados, **no autoaprendizaje ni decisiones del agente de guardar o depurar**.

Los recibos confirman integridad, presupuesto y modelo/variante en 12/12 sesiones. Fixtures fáciles, información disponible en disco, contexto precargado, autenticación normal compartida y runtime diferente frente a native limitan la extrapolación. Tokens con caché y coste OAuth reportado cero no equivalen a precio ni gratuidad. No se demuestra crecimiento autónomo ni escalabilidad de producción.

V1 falló por normalización; v2 usó un fixture favorable; v3 falló por un validador que mutaba la semilla: **los tres tuvieron cero inferencias**. V4 es el único dataset de modelos. Los artefactos históricos permanecen congelados.

## Decisión y siguiente experimento

Mantener `lexicalObservations: false` por defecto. La opción true es experimental, interna y explícita; no añade MCP/CLI ni despliegue. El runner usa una subclase opt-in y salida nueva v5, conservando legacy, gold, fixtures y consultas. V5 queda dispuesto para repetición futura; el cierre completó la preparación determinista y su segunda validación, **sin resultados de modelos v5 ni nuevas inferencias**. La comparación del padre de `deterministic.json` v4/v5 observó **180 filas en ambos y cero diferencias** en `delivered`, `truePositive`, `falseMemories`, `lostRelevant`, `precisionAtDelivered`, `recall`, `sourcesChecked`, `current`, `obsolete`, `rules` y `keys`; no se compararon bytes ni timestamps. Estos resultados deterministas no amplían la conclusión semántica de v4.

Próximo experimento propuesto, **no realizado**: extracción de consultas cortas/entidades en momentos de la tarea, fallback exploratorio explícito y evaluación del agente proponiendo noop/add/edit/retire con gold y evidencia, sin precargar skills. La precisión de una consulta exacta por sí sola no justifica activar el filtro general.
