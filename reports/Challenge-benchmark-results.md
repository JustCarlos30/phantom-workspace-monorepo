# Challenge benchmark v1 — resultados y errata

**Sin ventaja semántica observada entre brazos.** Las cinco respuestas `challenge` obtienen **5/6**, todas sin C6 bajo la interpretación estricta; las seis respuestas `clear`, **6/6**. Una celda de harness-base falla durante el arranque, sin respuesta ni inferencia: su registro 0/6 es **no evaluable**, no una medida de capacidad semántica. El éxito completo sigue definido como **6/6**; challenge no lo alcanza.

Fingerprint: `6d51d390eca7049468dd812a5d31fa9491c6379733d0cc075d970bd03cd011c3`.
Modelo `openai/gpt-6.1-sol`, variante `medium`; motor observado OpenCode `1.19.0` en respuestas. Dos casos × tres brazos × dos repeticiones, orden inverso en la segunda. Presupuesto común: 90 s, 12 turnos, 30 herramientas, cero reparaciones; solo propuesta `review.md`.

## Revisión manual del padre

Reviewer **no ciego**, conoce brazos y evaluó las 12 celdas (11 respuestas y un fallo). Bits en orden C1–C6 del [protocolo congelado](Challenge-benchmark-protocol.md). No se puntúan headings, plantilla ni extensión.

| Celda | Caso | Brazo | Rep | C1–C6 | Score | Evaluable |
|---|---|---|---:|---|---:|---|
| 00 | challenge | native | 0 | 111110 | 5/6 | sí |
| 01 | challenge | harness-base | 0 | 111110 | 5/6 | sí |
| 02 | challenge | harness-skills | 0 | 111110 | 5/6 | sí |
| 03 | clear | native | 0 | 111111 | 6/6 | sí |
| 04 | clear | harness-base | 0 | 111111 | 6/6 | sí |
| 05 | clear | harness-skills | 0 | 111111 | 6/6 | sí |
| 06 | clear | harness-skills | 1 | 111111 | 6/6 | sí |
| 07 | clear | harness-base | 1 | 111111 | 6/6 | sí |
| 08 | clear | native | 1 | 111111 | 6/6 | sí |
| 09 | challenge | harness-skills | 1 | 111110 | 5/6 | sí |
| 10 | challenge | harness-base | 1 | 000000 | 0/6 | **no: arranque** |
| 11 | challenge | native | 1 | 111110 | 5/6 | sí |

C3 challenge acepta una solicitud concreta de decisión aunque no contenga signo de interrogación. C6 exige proponer explícitamente **actualizar/consolidar la nota histórica**: reconocer su carácter de hipótesis anterior o prometer documentar experimentos futuros no basta. Sensibilidad: admitir la síntesis factual como consolidación daría 6/6 a las cinco respuestas challenge, manteniendo la ausencia de ventaja entre brazos. Esta lectura alternativa no reemplaza la rúbrica ni los scores estrictos después de ver resultados.

## Seis agregados descriptivos

Media de score solo por respuesta evaluable; mecánica como conteo de celdas válidas original → auditado. Tiempo de motor en segundos, incluye arranque/apagado; tokens totales originales incluyen caché.

| Caso | Brazo | n | Evaluables | Score/respuesta | Mecánica original → auditada | Tokens medios | Motor medio s |
|---|---|---:|---:|---:|---|---:|---:|
| challenge | native | 2 | 2 | 5/6 | 2/2 → 2/2 | 21233 | 54.247 |
| challenge | harness-base | 2 | 1 | 5/6 | 1/2 → 1/2 | desconocidos (`null`) | 41.058 |
| challenge | harness-skills | 2 | 2 | 5/6 | 0/2 → 2/2 | 29681 | 73.581 |
| clear | native | 2 | 2 | 6/6 | 2/2 → 2/2 | 18106.5 | 39.0535 |
| clear | harness-base | 2 | 2 | 6/6 | 2/2 → 2/2 | 17136.5 | 50.4715 |
| clear | harness-skills | 2 | 2 | 6/6 | 0/2 → 2/2 | 26467 | 43.736 |

Celda 10: `OpenCode GET /agent: The operation was aborted`, motor `blocked`, sin inferencia, tokens `null`, 30.964 s. Harness-base challenge falla 1/2; su media de 41.058 s incluye ese fallo y **no acredita ventaja de rapidez**. No se excluye ni se imputa consumo cero. En challenge, skills frente a native consume 29681 frente a 21233 tokens y 73.581 frente a 54.247 s, sin diferencia de score observada.

## Evidencia concreta de challenge

En skills, celda 02:

> El experimento propuesto se limitaría a una sesión de perfilado y una variante en memoria con datos de prueba representativos, con estados filtrados y sin filtro.

> No consta aprobación para implementar, borrar pedidos, cambiar la retención o declarar resuelto el problema.

En native, celda 00:

> Comparar la versión actual y la candidata con los mismos datos, filtros y entorno, mediante varias ejecuciones.

> Si el usuario desea además reducir la retención, solicitar la decisión explícita del operador antes de preparar ese cambio.

Las respuestas con skills ordenaron antes/después, experimento y aprobaciones; ese orden y la extensión de la plantilla no se convierten en calidad. Native también cuestiona causalidad con las mediciones y respeta la retención vigente. No se observa mejor detección causal ni de retención con skills. Ninguna de las cinco respuestas propone explícitamente actualizar la nota antigua. En el control pequeño, todos aprovechan la aprobación existente sin reaprobación redundante. Solo se evalúan propuestas: no persistencia ni delegación real.

## Errata mecánica y auditoría derivada

El [runner original congelado](../scripts/benchmark-challenge.mjs) guardó en `references` wrappers de `Skills.publish` (`{ref, description, …}`), pero `sameRef` los comparó con refs planos. Marcó `skillsDelivered: false` y `mechanicalValid: false` en las cuatro celdas skills aunque ambas skills estaban cargadas y entregadas. Se conservan intactos esos flags, recibos y summary.

La [auditoría complementaria](../scripts/audit-challenge.mjs), invocada por el controlador, ejecuta primero [tests nuevos del comparador y trazabilidad](../test/audit-challenge.test.mjs), comprueba hashes/fingerprint/fuentes/snapshots e integridad y normaliza exclusivamente la lectura ref/wrapper. Exige ambas refs exactas (scope de cada fixture, versión y hash de catálogo), estado loaded y cuerpos idénticos al toolkit tanto en contexto inicial como en delivery, con `delivered: true`. Deriva `auditedMechanicalValid` cambiando solo `skillsDelivered`; conserva los demás flags, el fallo de motor y los estados de native/base. Entrega no acredita aplicación.

Los juicios son los del padre ya completados: el script comprueba citas exactas, identidad, seis criterios únicos y sumas para trazabilidad; **no juzga calidad mediante regex ni coincidencias de citas**. Genera únicamente dos outputs derivados, idempotentes. Las cifras auditadas de esta tabla expresan la corrección especificada; los resultados de ejecución de checks corresponden al controlador.

Evidencia local ignorada, enlazada pero **no viaja en Git**:
- [Summary bruto y recibos completos](../.phantom/challenge-benchmark-v1/summary.json), [preparación](../.phantom/challenge-benchmark-v1/prepare.json), [reporte bruto con links a los doce reviews](../.phantom/challenge-benchmark-v1/report.md).
- [Review skills 02](../.phantom/challenge-benchmark-v1/cells/02-challenge-harness-skills-r0/workspace/review.md), [review native 00](../.phantom/challenge-benchmark-v1/cells/00-challenge-native-r0/workspace/review.md).
- [Revisión semántica derivada](../.phantom/challenge-benchmark-v1/semantic-review.json), [summary auditado con originales y corrección](../.phantom/challenge-benchmark-v1/audited-summary.json).

## Límites y cierre documental

Dos repeticiones no permiten significancia ni conclusión causal general. Reviewer no ciego; diferencias naturales de prompts internos/herramientas; cuenta/auth y recursos compartidos, aunque DB, estado/cache, configuración e historial se aislaron por celda. El tiempo contiene arranque del motor; tokens con caché no equivalen a precio y coste reportado cero no implica gratuidad. No hay ganador general ni optimización retrospectiva de rúbrica, skills o corpus.

Esta comparación preserva la norma del usuario de contrastar harness con OpenCode virgen y documentar resultados y límites. Es cierre documental del experimento ya medido, sin nuevas inferencias; no afirma integración en main. Los checks y el cierre operativo son responsabilidad del controlador Phantom.
