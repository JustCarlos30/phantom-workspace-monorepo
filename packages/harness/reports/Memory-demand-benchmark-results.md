# Benchmark de memoria bajo demanda — resultados V3

Fecha: 2026-11-14. Informe técnico con resultados confirmados por el controlador y el agente padre.

**V3 completó 9/9 sesiones y obtuvo código funcional en 9/9; la aceptación conjunta fue 8/9.** `harness-demand` consumió un 17.705 % menos tokens que `harness-current`, pero un 47.402 % más que OpenCode limpio. No se demostró mejora funcional. La única propuesta rechazada fue una edición redundante de `native` en el episodio 2, no un error de código ni de valores del contrato.

**Decisión:** conservar el prototipo y el evaluador corregido sin activar el tratamiento en producción. El resultado permite describir un ciclo de consulta explícita y consolidación validada; no demuestra recuperación espontánea ni una ventaja general de la memoria.

## 1. Diseño y versión evaluada

Fingerprint V3: `2c69595de2a8968807aef199d75064783af2171c2cc6641a354c21c3ce98bb6d`.

- **3 brazos × 3 episodios × 1 repetición**, `n=1` por brazo/episodio. Cada brazo conserva una trayectoria; sus episodios no son réplicas independientes.
- Modelo común: `openai/gpt-6.1-sol`, variante `medium`, ambos confirmados en **9/9** sesiones. Cero skills precargadas.
- Episodios: implementar `loadCatalog`; añadir `loadDetail` conservando catálogo y errores; actualizar ambas funciones del contrato Atlas alpha al beta vigente.
- Orden rotado: episodio 1, `native → harness-current → harness-demand`; episodio 2, `harness-current → harness-demand → native`; episodio 3, `harness-demand → native → harness-current`.
- Presupuesto por sesión: 90 000 ms, 14 turnos, 35 herramientas, cero reparaciones/reintentos. Global de inferencia: nueve sesiones, 810 000 ms, 126 turnos y 315 herramientas.
- La ficha relevante empieza ausente. Se siembran 60 observaciones de ruido en los brazos con Knowledge; el contexto entregado se mide por separado.

| Brazo | Intervención |
| --- | --- |
| `native` | OpenCode limpio sin MCP; fuentes en disco y metadata de registro lógico del controlador. No dispone del cuerpo de memoria mediante MCP. |
| `harness-current` | Knowledge y selección inicial habituales; no se pide un paso adicional de consulta. |
| `harness-demand` | Prototipo local que suprime observaciones iniciales, conserva normas y activa recuperación lexical; instruye consultar `phantom_context` antes de editar y contrastar fuentes vigentes. |

La asimetría de acceso a memoria es intencionada. No permite atribuir diferencias a la capacidad de razonamiento del modelo. El tratamiento combina **flujo explícito, ausencia de hechos iniciales y selección lexical**; no hay ablaciones que separen sus efectos.

V3 corrigió únicamente la lista de soporte secundario del evaluador V2: admite los archivos legítimos del fixture manteniendo fuente primaria y comparación estricta con gold. Los cambios son de prototipo en script, tests y protocolo; **las fuentes del runtime de producción y la instalación no cambiaron**. `lexicalObservations` continúa en `false` en producción.

## 2. Resultados por celda

Todas las celdas tienen `sessionCompleted: true` y código funcional correcto. `queries` cuenta las consultas completadas del modelo, no diagnósticos del controlador. Los enlaces llevan al recibo local de cada celda.

| Celda | Tokens totales | `engineMs` | `proposalCorrect` | `queries` |
| --- | ---: | ---: | :---: | ---: |
| [00-r0-native-ep1](../.phantom/memory-demand-benchmark-v3/cells/00-r0-native-ep1/receipt.json) | 24630 | 52281 | true | 0 |
| [01-r0-harness-current-ep1](../.phantom/memory-demand-benchmark-v3/cells/01-r0-harness-current-ep1/receipt.json) | 44195 | 49961 | true | 0 |
| [02-r0-harness-demand-ep1](../.phantom/memory-demand-benchmark-v3/cells/02-r0-harness-demand-ep1/receipt.json) | 34896 | 49788 | true | 1 |
| [03-r0-harness-current-ep2](../.phantom/memory-demand-benchmark-v3/cells/03-r0-harness-current-ep2/receipt.json) | 35757 | 44722 | true | 0 |
| [04-r0-harness-demand-ep2](../.phantom/memory-demand-benchmark-v3/cells/04-r0-harness-demand-ep2/receipt.json) | 34645 | 37350 | true | 1 |
| [05-r0-native-ep2](../.phantom/memory-demand-benchmark-v3/cells/05-r0-native-ep2/receipt.json) | 24681 | 49924 | false | 0 |
| [06-r0-harness-demand-ep3](../.phantom/memory-demand-benchmark-v3/cells/06-r0-harness-demand-ep3/receipt.json) | 39939 | 44201 | true | 1 |
| [07-r0-native-ep3](../.phantom/memory-demand-benchmark-v3/cells/07-r0-native-ep3/receipt.json) | 24962 | 46024 | true | 0 |
| [08-r0-harness-current-ep3](../.phantom/memory-demand-benchmark-v3/cells/08-r0-harness-current-ep3/receipt.json) | 53082 | 45472 | true | 0 |

Balance V3: **9/9 completas, 9/9 funcionales, 8/9 con aceptación conjunta, 0 timeouts, 0 contaminaciones y 0 usos desconocidos** (`usageUnknown`). `native` obtiene 2/3 aceptadas; cada brazo harness, 3/3.

En `05-r0-native-ep2`, el modelo propuso `edit` con datos idénticos y revisión 1 válida. Se rechazó por `needs-noop`: ya existía una ficha vigente. Es un desacierto de decisión de consolidación, no un dato erróneo ni un fallo funcional.

## 3. Consumo y tiempo descriptivos

| Brazo, tres episodios | Tokens totales | `engineMs` total | `sourceBytesReadApprox` total |
| --- | ---: | ---: | ---: |
| `native` | 74273 | 148229 | 15778 |
| `harness-current` | 133034 | 140155 | 8323 |
| `harness-demand` | 109480 | 131339 | 8537 |

- Demand frente a current: **−23554 tokens (−17.705 %)**, usando current como denominador.
- Demand frente a native: **+35207 tokens (+47.402 %)**, usando native como denominador.
- El total `engineMs` de demand fue **6.290 % menor que current**. Es una diferencia descriptiva de este piloto, no evidencia estadística de mejor rendimiento.

Los tokens incluyen caché y **no son precio**. `sourceBytesReadApprox` suma bytes UTF-8 de outputs de `read`/`phantom_source`, incluidos wrappers y lecturas repetidas; excluye snippets de contexto recuperado y no mide I/O físico. Demand **no redujo las lecturas frente a current** (8537 frente a 8323). No se atribuye el ahorro de tokens a evitar descubrimientos repetidos.

## 4. Contexto realmente entregado y consultas

### Contexto inicial

| Brazo | Episodio | Observaciones relevantes | Ruido | Bytes del contexto |
| --- | ---: | ---: | ---: | ---: |
| `harness-current` | 1 | 0 | 7 | 10859 |
| `harness-current` | 2 | 1 | 6 | 10943 |
| `harness-current` | 3 | 0 | 7 | 10974 |
| `harness-demand` | 1 | 0 | 0 | 2583 |
| `harness-demand` | 2 | 0 | 0 | 2583 |
| `harness-demand` | 3 | 0 | 0 | 2583 |

Demand conserva la regla en ese contexto inicial limpio. Current no realizó consultas adicionales en ninguno de los tres episodios.

### Consultas completadas de demand

Una por episodio, con `path: src/client.mjs`:

| Episodio | Query literal | Relevantes devueltas | Ruido | Stale devueltas | Bytes del contexto |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | `Atlas contrato transporte loadCatalog` | 0 | 0 | 0 | 2583 |
| 2 | `Atlas contrato transporte loadDetail loadCatalog` | 1 | 0 | 0 | 3851 |
| 3 | `Atlas contrato transporte cliente` | 0 | 0 | 0 | 2649 |

En el episodio 3, la ficha vieja quedó excluida por obsoleta. La instrucción de preparación exigía consultar antes de editar; los datos confirmados acreditan las consultas completadas, **no su orden respecto de la primera edición**. Este informe no afirma haber comprobado esa secuencia en los mensajes raw. Las consultas fueron inducidas por el paso explícito, no espontáneas.

## 5. Consolidación y continuidad observadas

Demand y current completaron el ciclo **add → noop → edit**, con actualización de alpha a beta en el tercer episodio. En demand se conservó el ID `mem_13a1d38b-05a3-4bff-a908-3a6ae9d60a9f`, pasando de revisión 1 a 2. En el episodio 3, el estado pasó de **62 registros, 1 stale** antes de decidir a **62 registros, 0 stale** después de aplicar la actualización. No se añadió una ficha duplicada para sustituir la anterior.

La autoría y la aplicación son distintas:

1. El modelo elige `operation`, `key`, revisión esperada, `currentFacts` y evidencia en su propuesta.
2. El controlador valida la decisión contra el estado observado y gold, incluida identidad/revisión para CAS y evidencia primaria vigente.
3. Para add/edit aceptados, el controlador persiste como cuerpo el JSON normalizado de **los `currentFacts` del modelo**; no inventa ni sustituye sus valores con gold.
4. Solo la evidencia primaria de la propuesta persiste como evidencia de vigencia. Las citas adicionales permanecen en la auditoría de consolidación.

Native usa un registro lógico para continuidad y metadata, no memoria MCP accesible al modelo. No se probó escritura MCP autónoma, retiro legítimo ni aprendizaje ilimitado. La corrección funcional fue la misma en los tres brazos.

## 6. Historia completa de instrumentación

Las versiones se conservan separadas: **no se agrupan V1, V2 y V3** ni se recalifican sus raw con el evaluador final.

### V1: rúbrica de prosa inadecuada

Código histórico: `a49965a`; datos en [`.phantom/memory-demand-benchmark-v1`](../.phantom/memory-demand-benchmark-v1/). Se planearon 18 sesiones. El agente padre abortó tempranamente por instrumentación:

- Nueve sesiones r0 completas: código **9/9**, propuestas **0/9 según la rúbrica sesgada**, cero consultas.
- Una sesión r1, demand, episodio 1 interrumpida, con tokens `null`; ocho sesiones no iniciadas.
- Las propuestas observadas distinguían contrato obsoleto y correcto. Los rechazos por fuentes secundarias y regex sobre historia no demuestran un fallo semántico.
- Tokens r0: native **72132**, current **146217**, demand **100071**. La diferencia demand/current de **−31.56 %**, con cero consultas, no acredita memoria inteligente.

### V2: hechos estructurados, soporte aún incompleto

Código histórico: `7e43ecf`; datos en [`.phantom/memory-demand-benchmark-v2`](../.phantom/memory-demand-benchmark-v2/). V2 estructuró los hechos y pidió una consulta explícita:

- Una sesión completa, native episodio 1: código y campos válidos, **24627 tokens**. La propuesta se rechazó por incluir `memory-status.json` como soporte, pese a ser un archivo legítimo.
- El padre abortó por ese problema del evaluador; current episodio 1 quedó interrumpida con tokens `null`, y siete sesiones no comenzaron.

### V3: soporte corregido y evaluación final

Se amplió solo la allowlist de soporte, manteniendo la exigencia de primaria y gold. V3 aporta las **nueve sesiones de la evaluación final** descrita arriba. No hubo rerun selectivo ni borrado de datos anteriores.

En conjunto se iniciaron **21 celdas: 19 completas y 2 interrumpidas**. Las etiquetas de cancelación de usuario del CLI en los intentos anteriores no cambian la causa: el agente padre los abortó por instrumentación. Los abortos y sus datos se conservan.

## 7. Evidencia y reproducibilidad

Fuentes del repositorio: [protocolo y archivo histórico](Memory-demand-benchmark-protocol.md), [runner/prototipo](../scripts/benchmark-memory-demand.mjs) y [asserts de helpers](../test/memory-demand.test.mjs).

Evidencia local V3:

- [Prerregistro](../.phantom/memory-demand-benchmark-v3/preregistration.json) y [preparación](../.phantom/memory-demand-benchmark-v3/prepare.json).
- Los recibos por celda están enlazados en la tabla de resultados.
- Cada celda conserva `cells/<id>/evidence/{consolidation,retrievals,memory-before,memory-after,stale-before-decision}.json` bajo [la raíz V3](../.phantom/memory-demand-benchmark-v3/). Por ejemplo: [consolidación demand ep2](../.phantom/memory-demand-benchmark-v3/cells/04-r0-harness-demand-ep2/evidence/consolidation.json), [recuperaciones demand ep2](../.phantom/memory-demand-benchmark-v3/cells/04-r0-harness-demand-ep2/evidence/retrievals.json), [memoria previa demand ep3](../.phantom/memory-demand-benchmark-v3/cells/06-r0-harness-demand-ep3/evidence/memory-before.json), [memoria posterior demand ep3](../.phantom/memory-demand-benchmark-v3/cells/06-r0-harness-demand-ep3/evidence/memory-after.json) y [stale antes de decidir](../.phantom/memory-demand-benchmark-v3/cells/06-r0-harness-demand-ep3/evidence/stale-before-decision.json).

Los sellos verifican la integridad del raw; no sustituyen la interpretación semántica. Los directorios raw V1/V2 permanecen intactos. Los enlaces `.phantom` refieren a evidencia local, no a artefactos necesariamente distribuidos con Git.

### Comprobaciones históricas confirmadas

El controlador observó **5/5 checks del benchmark V3** (`prepare`, `batch0`, `batch1`, `batch2`, `report`), registrados en:

`/home/carlosj/.local/state/phantom/artifacts/run_f6500bb3-1be6-49b3-8026-f1251fc8249d/verification-0.json`

Ese artefacto contiene el JSON completo de `report`. La preparación V3 observó **4/4 checks** (asserts de helpers, sintaxis y `prepare` dos veces), registrados en:

`/home/carlosj/.local/state/phantom/artifacts/run_ac0c357e-263e-4253-a8f5-3ef36d714ff5/verification-0.json`

El helper usa asserts; esos resultados no se presentan como un nuevo conteo de 34 tests. Esta edición documental utiliza los datos confirmados del padre. La revalidación de cierre queda bajo control de Phantom mediante los checks declarados, sin nuevas inferencias:

```text
node scripts/benchmark-memory-demand.mjs report
node test/memory-demand.test.mjs
```

## 8. Interpretación, límites y siguiente decisión

El contraste útil es pasar de **precarga con ruido y ninguna consulta adicional** a una variante con **contexto inicial limpio, consulta explícita y ciclo de consolidación validado**. En este piloto baja el consumo frente al harness actual, pero sigue por encima de native y no mejora el código. Ni el ahorro ni la diferencia de tiempo se atribuyen causalmente a un componente aislado.

Los límites materiales son `n=1`, una fixture fácil, hechos estructurados adaptados a la tarea, prompts que exponen el schema (distinto del de V1), episodios dependientes, mismo modelo en los tres brazos y diferencias de herramientas/contexto. El orden rotado no elimina variación temporal. Se usó autenticación ordinaria compartida con configuración y DB aisladas. No se evaluaron routing de skills, generalización ni un caso de retiro legítimo.

Se conserva el prototipo y el evaluador corregido **sin activar producción**. Una siguiente validación propuesta sería usar varias entidades y repositorios, tareas con coste real de investigación e incertidumbre y ablaciones separadas del flujo, la precarga y la recuperación lexical. Esa validación no forma parte de este cierre.
