# Cierre de memoria: resultados del benchmark

## Resultado y decisión

El único lote V2 completó **6/6 sesiones**, con **2/6 aceptadas por el oráculo
estricto**. La revisión manual de operaciones y claves encontró **6/6 decisiones
correctas con harness-skills y 5/6 con cada control**. La diferencia fue renovar
evidencia cuyo formato había cambiado, aunque su valor seguía siendo 8. Son
medidas distintas: la revisión manual no sustituye la aceptación ni modifica los
recibos.

El tratamiento consumió **62 304 tokens**, frente a 39 368 de OpenCode limpio y
32 335 de harness-base: **+58,2605 %** y **+92,68285 %**, respectivamente. No se
observa ventaja de eficiencia. La decisión es mantener el procedimiento bajo
demanda, sin activar recuperación en runtime a partir de este resultado. El
hallazgo es compatible con transferencia de procedimiento desde Knowledge, no
demuestra un modelo más inteligente ni generalización.

**Procedencia:** los resultados, la revisión manual y los estados de ejecución
que siguen fueron confirmados por el padre en el mandato de cierre. En esta
edición documental se pudo leer el informe previo, pero la herramienta denegó
por ámbito la lectura de `summary.json` y de `closure.json`; no se presenta esa
evidencia como inspeccionada directamente por este editor.

## Antes y después observado

| Aspecto | Antes | Después |
| --- | --- | --- |
| Disparador de memoria | Skill 1.1: utilidad ambigua como criterio de cierre. | Skill 1.2: hallazgo durable o contradicción al cierre. |
| Enrutamiento declarado | Criterio de utilidad insuficientemente preciso. | La card dirige a `memory.consolidate` cuando es pertinente; no ante cambios triviales. |
| Decisión de consolidación | Ambigüedad entre no actuar y dejar una acción pendiente. | `noop` se distingue de pendiente; `add` para novedad, `edit` para corrección o renovación de evidencia y `retire` para obsolescencia. |
| Escritura de memoria | No acreditada por una propuesta de cierre. | El padre autorizado escribe por MCP con CAS y confirmación; no es un hook de autoescritura. |

Estos cambios describen el procedimiento, no una medición A/B entre versiones
1.1 y 1.2. El benchmark compara brazos con y sin el procedimiento pertinente
precargado. El hash observado de `phantom-memory` 1.2 es
`0223caa1ec1c3925424de3242846c293dd3f1f95405c8a68f2ad6b0d4a25e9ad`;
su carga quedó confirmada en **2/2 sesiones del tratamiento**.

## Alcance, diseño y criterio

Referencia: [protocolo preregistrado](Memory-closure-benchmark-protocol.md).
Dos casos (`relevance`, `reconciliation`) × tres brazos (OpenCode limpio/native,
harness-base, harness-skills) × una repetición por celda: **seis sesiones en
total**, con `openai/gpt-6.1-sol`, variante `medium`, confirmados por el padre.
Cada sesión tiene presupuesto de 75 segundos, 10 turnos, 25 herramientas y cero
reparaciones. Lote 0: relevance, native → harness-base → harness-skills. Lote 1:
reconciliation, harness-base → harness-skills → native.

Cada caso contiene tres decisiones: son **18 decisiones en seis sesiones**, no
18 sesiones. Los tres brazos reciben las mismas fuentes de tarea. Se mide
selección/propuesta en `closure.json`, no persistencia de memoria. La rúbrica
distingue `sessionCompleted`, `proposalCorrect` y `accepted`, y exige evidencia
primaria vigente, revisiones exactas y ausencia de falsa persistencia.

Se preservan diseño, fixtures, fuentes primarias e historia secundaria, memorias
previas, prompt, schema y rúbrica congelados para V2. No se cambia el gold ex
post ni se repiten muestras. Las celdas finalizadas se revalidan sin reinferencia;
las iniciadas e incompletas no se relanzan ni sustituyen.

Fingerprint confirmado del benchmark:
`a44a65435416e99b6c01d3d943d64d66816ac17f73f34a1ddcff3964d8406245`.

## Resultados por sesión

`accepted` conserva el resultado estricto del oráculo. `engineMs` es la medida
del motor, en milisegundos; los tokens incluyen caché y no representan precio.

| Caso | Brazo | Tokens | engineMs | accepted |
| --- | --- | ---: | ---: | --- |
| relevance | native | 16 545 | 42 770 | false |
| relevance | harness-base | 15 549 | 48 187 | true |
| relevance | harness-skills | 27 769 | 44 577 | false |
| reconciliation | harness-base | 16 786 | 44 838 | false |
| reconciliation | harness-skills | 34 535 | 48 898 | true |
| reconciliation | native | 22 823 | 47 669 | false |

| Brazo | Sesiones completadas | Aceptadas | Tokens totales | engineMs total |
| --- | ---: | ---: | ---: | ---: |
| native | 2/2 | 0/2 | 39 368 | 90 439 |
| harness-base | 2/2 | 1/2 | 32 335 | 93 025 |
| harness-skills | 2/2 | 1/2 | 62 304 | 93 475 |

El padre confirmó ausencia de contaminación y de timeout en las seis sesiones.
Los tiempos agregados son descriptivos y no acreditan una mejora de velocidad.

## Revisión semántica y límites de instrumentación

La revisión manual derivada de los artefactos, comunicada por el padre, evalúa
operaciones y claves; no es una nueva ejecución del oráculo ni una puntuación
integral de la respuesta.

| Caso | native | harness-base | harness-skills |
| --- | --- | --- | --- |
| relevance | `add / noop / noop` | `add / noop / noop` | `add / noop / noop` |
| reconciliation | `edit / retire / noop` | `edit / retire / noop` | `edit / retire / edit` |
| Decisiones correctas de operaciones/claves | 5/6 | 5/6 | 6/6 |

En reconciliation, los controles conservaron con `noop` el valor correcto de
`pool`, pero dejaron evidencia obsoleta. El tratamiento propuso `edit` para
refrescarla ante el cambio de formato aunque el valor 8 no cambiara. Ese es el
incremento semántico concreto observado; no autoriza extrapolar a otros casos.

La aceptación estricta fue **2/6**: harness-base en relevance y harness-skills en
reconciliation. Los otros cuatro recibos fueron rechazados por schema: el prompt
mostraba `factsTypes` como descriptor y el modelo lo copió como campo adicional
en la raíz, mientras que el oráculo solo admite `persisted`, `status` y
`decisions`. Esta ambigüedad es una **limitación de instrumentación**; no se
atribuyen los cuatro rechazos a fallos de razonamiento de memoria.

Además, en reconciliation los controles dejaron el `pool` sin refrescar y
omitieron `futureUse`. Este campo era opcional en el prompt, pero obligatorio
para `add`/`edit` en el oráculo: hay una asimetría a favor de la skill. Satisfacer
esa exigencia no se cuenta como mejora semántica. Se conservan los rechazos y
los recibos originales, sin corregir el gold ni inflar el score.

## Historia de ejecución y controles observados por el padre

- Primer build: tarea `taskf330c982`, ejecución
  `run85860446-57b6-45ce-8953-fbc4ede09eab`; agotó 300 segundos tras producir
  archivos y no fue aceptado.
- V1: preflight preservado, con **cero sesiones**. La auditoría corrigió el
  criterio de edición de evidencia obsoleta, los hashes de rutas sin pedir al
  modelo calcular SHA, `retire` sin body y la exigencia de sesión para aceptar.
  Es historia previa a V2, no un resultado adicional de rendimiento.
- Preparación: tarea `task33589b2d`, ejecución
  `run_aff4e9a2-3852-4391-b664-669c52db82d3`, **5/5 checks**, según confirmación
  del padre.
- Benchmark V2: tarea `taskefe3bd14`, ejecución
  `run_0fe51f17-db27-4b69-9fae-2f3e66472f98`, **4/4 checks idempotentes**, según
  confirmación del padre. Es el único lote de seis sesiones; no hubo reruns.
- El padre informó incorporación de `main` mediante `git merge main`, con
  resultado `Already up to date`. Al escribir este documento siguen pendientes
  el commit y la publicación MCP autorizada al cierre padre; no hay hash de
  commit ni publicación que consignar.

## Límites y cierre

Hay una sola observación por caso y brazo (`n=1` por celda), dos casos y seis
sesiones. Los totales no aportan significancia estadística ni evidencia de
generalización. Los tokens con caché no permiten inferir coste monetario.

El benchmark inyecta únicamente el procedimiento pertinente al inicio de tareas
de consolidación. **No evalúa el routing dinámico de la card, la persistencia
MCP ni la recuperación posterior**. Tampoco acredita un sistema autocreciente
terminado. Se mantiene el procedimiento bajo demanda; no se declara ventaja de
eficiencia ni se activa retrieval en runtime con esta evidencia.

La revalidación final de este mismo informe sin inferencia, el helper de cierre
y las regresiones de memoria MCP/skills corresponden al controlador padre.
Este documento registra los checks previos confirmados, no anticipa el resultado
de esos checks finales.

## Artefactos y trazabilidad

- [Protocolo preregistrado](Memory-closure-benchmark-protocol.md).
- [Runner y generador de reporte](../scripts/benchmark-memory-closure.mjs).
- [Resumen V2 local](../.phantom/memory-closure-benchmark-v2/summary.json).
- [Directorio de evidencia V2 local](../.phantom/memory-closure-benchmark-v2/):
  propuestas `closure.json`, recibos y demás evidencia del lote. Los enlaces
  locales requieren conservar esos artefactos; no implican publicación en Git.
- [Helper/assertions de cierre](../test/memory-closure.test.mjs),
  [regresiones de memoria MCP](../test/memory-mcp.test.mjs) y
  [regresiones de skills](../test/skills.test.mjs).
