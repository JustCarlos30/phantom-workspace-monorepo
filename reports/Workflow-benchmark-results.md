# Resultados del benchmark de workflows — v2

**Las 12 celdas fueron aceptadas; no se observa mejor calidad con skills y sí mayor consumo de tokens y tiempo medio en ambos casos.** Es una comparación descriptiva, sin significancia estadística ni conclusión causal general.

## Identidad y procedencia

- Estado observado: `valid=true`. Modelo: `openai/gpt-6.1-sol`; variante: `medium`.
- Fingerprint v2 completo: `e93b49b3bbbf6c0cadebb97353f9546fb5e5d0c75d5ed962c90e8d20ad317594`.
- Diseño: **2 casos × 3 brazos × 2 repeticiones = 12 celdas**. `native` es OpenCode virgen; `harness-base`, Phantom sin skills; `harness-skills`, el mismo harness con la skill pertinente.
- Datos: observaciones exactas de `summary.json` suministradas por el padre, que leyó los artefactos originales. Este cierre no realizó nuevas inferencias.

Detalle local ignorado: [report.md](../.phantom/workflow-benchmark-v2/report.md), [summary.json](../.phantom/workflow-benchmark-v2/summary.json) y [prepare.json](../.phantom/workflow-benchmark-v2/prepare.json). **La evidencia cruda no viaja con Git**; estas tablas conservan las observaciones. Para reproducir: [protocolo congelado](Workflow-benchmark-protocol.md).

V1 se preserva como diagnóstico inválido: `valid=false`, 12 fallos anteriores a inferencia, ninguna inferencia, por entorno sin acceso a autenticación. V2 cambia solo aislamiento/auth y conserva criterios, casos, modelo, presupuesto y orden. Las afirmaciones del protocolo previo sobre ausencia de resultados v2 quedan temporalmente superadas por este informe.

## Agregados

Tokens totales originales, sin reconstruir ni renormalizar; tiempos medios del motor/helper (`meanEngineMs / 1000`), redondeados a un decimal. Ambos casos alcanzaron fracción media de requisitos igual a 1 en todos los brazos.

| Caso | Brazo | n | Aceptadas | Tokens totales medios | Motor/helper (s) |
|---|---|---:|---:|---:|---:|
| card | native | 2 | 2 | 10544 | 34.3 |
| card | harness-base | 2 | 2 | 13288.5 | 38.7 |
| card | harness-skills | 2 | 2 | 24468.5 | 47.6 |
| memory | native | 2 | 2 | 12818.5 | 45.1 |
| memory | harness-base | 2 | 2 | 15538.5 | 49.6 |
| memory | harness-skills | 2 | 2 | 19497 | 52.7 |

## Observaciones por celda

| ID | Aceptación | Tokens totales | engineMs exactos |
|---|---|---:|---:|
| 00-card-native-r0 | Sí | 10603 | 36238 |
| 01-card-harness-base-r0 | Sí | 13293 | 39891 |
| 02-card-harness-skills-r0 | Sí | 24406 | 44611 |
| 03-memory-native-r0 | Sí | 12909 | 47194 |
| 04-memory-harness-base-r0 | Sí | 15482 | 48742 |
| 05-memory-harness-skills-r0 | Sí | 19524 | 52469 |
| 06-memory-harness-skills-r1 | Sí | 19470 | 53017 |
| 07-memory-harness-base-r1 | Sí | 15595 | 50386 |
| 08-memory-native-r1 | Sí | 12728 | 43027 |
| 09-card-harness-skills-r1 | Sí | 24531 | 50538 |
| 10-card-harness-base-r1 | Sí | 13284 | 37602 |
| 11-card-native-r1 | Sí | 10485 | 32289 |

## Interpretación y límites

Todos pasan el oráculo común: no hay evidencia de mejor calidad. El coste medido en tokens y tiempo aumenta de native a base y a skills en las medias de ambos casos. Los tokens totales incluyen contadores de caché y **no equivalen a precio/dinero**; el coste de factura es desconocido. Un coste OAuth reportado como cero no acredita gratuidad.

Las credenciales de cuenta y recursos del motor son compartidos; DB, configuración, historial, estado/caché y skills externas están aislados por celda. Los tiempos incluyen arranque/verificación; motor/helper y total auditado son métricas distintas. Los prompts funcionales son muy explícitos y difieren entre runtimes por contrato/contexto/herramientas. La memoria inicial está vacía. Dos repeticiones no permiten significancia; tampoco se aísla el efecto del MCP. `memory` mide nota/propuesta, no persistencia MCP ni ciclo completo, investigación o delegación exhaustiva.

## Corrección ODD y alcance

Sí existe «Como ODD» en [carriles.md:3](../research_notes/Harness%20adaptativo%20y%20contexto%20eficiente/carriles.md#L3): etiqueta informal del usuario para graduar esfuerzo, no metodología formal. Su tabla de carriles es propuesta; [README](../README.md#conversación-tareas-y-cards) documenta `ask`/`inspect`/`do`/`card` implementados. Un router adaptativo automático no está acreditado.

La comparación frente a OpenCode virgen responde a la norma declarada de memoria project `mem_695a5f64-2d79-4c0d-99b4-0e9ea360ca42`; la corrección ODD corresponde al hallazgo workspace `mem_23d15a06-83a5-4671-ab1c-ce54a7e0977d`. Este cierre documental no acredita integración a main.
