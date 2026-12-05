# Validación de orientación de paths (a404a79)

Estado: informe de evidencia y límites para integración. No reimplementa código. Los resultados de los checks los registra y ejecuta el controlador; este documento no los reproduce como observaciones propias del executor.

## Cambio evaluado

Commit `a404a79` ("Añadir orientación de paths; pendiente aceptación comparativa") sobre `a4d45c5`. Toca:

- `src/gate.mjs`
- `src/runtime.mjs`
- `test/gate-dialect.test.mjs`
- `test/communication.test.mjs`

## Comportamiento y preservación de guards

En `src/gate.mjs`, la función `authorize` mantiene sus validaciones y añade texto de orientación en los errores:

- `readGuidance(root)` (`src/gate.mjs:16`) se adjunta a fallos de lectura vía `withGuidance` (`src/gate.mjs:13-15`). Indica el root vigente del intento y que las rutas deben quedar dentro de él.
- `writeGuidance(root, scope)` (`src/gate.mjs:17`) se adjunta a fallos de escritura. Indica el root y los archivos exactos del scope.
- `withGuidance` solo añade `guidance` si el error no lo trae ya; no sustituye ni silencia el error original.

Guards que se conservan sin cambios de lógica en el código leído:

- Bloqueo de `conversation` (`src/gate.mjs:20`).
- Comandos shell solo con coincidencia exacta en `shell.commands` y `workdir` igual al root real (`src/gate.mjs:22-28`).
- Lectura solo dentro del root vía `boundedPath` (`src/gate.mjs:34`).
- Escritura solo en lane `direct`, solo archivos exactos del `scope` (`src/gate.mjs:37-42`), archivo regular obligatorio y `create` rechazado (`src/gate.mjs:43-46`).

La orientación no amplía permisos: los errores siguen lanzándose igual; solo cambia su mensaje.

Cambio en `src/runtime.mjs`: `promptFor` incorpora la orientación de contexto al prompt. Su efecto medido en bytes se describe en la sección de medición.

## Evidencia previa (procedencia)

Registrada en la tarea `task_ab737d8b-9379-41d3-93f5-a85f1926b09b`, ejecutada por un run anterior y no por este executor:

- 142 regresiones existentes pasaron.
- 13 tests de orientación pasaron (4 añadidos).
- El judge acreditó req:1 y req:2.
- Quedaron pendientes: bytes del prompt y benchmark vivo. Esa tarea se bloqueó por `goal unverifiable`, no por fallos de tests.

Esta evidencia debe leerse como registro de la tarea anterior. Este run la vuelve a verificar mediante los checks registrados de esta tarea.

## Checks de esta tarea

| Check | Tipo | Qué prueba | Autoridad |
|---|---|---|---|
| `paths-regression` | regression | Suite existente (control, symlinks, contract-lint, contract-execution, claude-code, claude-code-engine, runtime); mínimo 142 tests | Controlador |
| `paths-guidance` | acceptance | `test/gate-dialect.test.mjs` y `test/communication.test.mjs`; mínimo 13 tests | Controlador |
| `prompt-bytes` | acceptance | Compara `promptFor` de `a4d45c5` con `a404a79` con los mismos helpers, spec fija y `profile {}`, en formatos `compact` y `pretty` | Controlador |
| `live-native-harness` | acceptance | Ejecuta `scripts/benchmark-model-revision.mjs` existente | Controlador |

El controlador registra los resultados de estos checks. El executor no los copia en este informe.

## Medición de prompt

Método: `promptFor` del baseline (`a4d45c5`, extraído con `git show` y evaluado con los mismos helpers `responsePolicy`, `economyPolicy`, `encodeContext`) frente a `promptFor` de `a404a79`. Spec: `{goal:'Corregir sum.mjs', lane:'direct', workspace:'/workspace/child', scope:['sum.mjs']}`, profile `{}`.

Medición observada por el padre antes de este run: el incremento fue de +431 bytes en ambos formatos (`compact` y `pretty`). El check `prompt-bytes` vuelve a medirlo y afirma el delta de 431 bytes.

Esto es un coste de tamaño de prompt. No demuestra mejora de velocidad ni de coste en tokens del modelo.

## Benchmark vivo (`live-native-harness`)

Método, según el script existente `scripts/benchmark-model-revision.mjs`:

- Brazo 1: OpenCode limpio, sin harness.
- Brazo 2: harness actual.
- Mismo modelo `openai/gpt-6.1-sol`, variante `medium`.
- Una repetición por brazo.
- Fixture de suma, en directorios temporales aislados.

Este check acredita compatibilidad básica de ambos brazos con verificación externa del fixture. Los resultados son autoridad del controlador, que los comunica al cierre.

## Límites

- Una repetición por brazo: no es significativa estadísticamente.
- Fixture de suma: compatibilidad básica, no representa la diversidad de tareas reales.
- El benchmark no demuestra causalidad de la orientación de paths sobre el comportamiento del agente.
- No demuestra reducción de rechazos de agentes ni de bloqueos por path.
- No afirma mejora de velocidad, coste ni cobertura total.
- El benchmark no es finalización de Git: no crea commits ni cambia HEAD.
- Este informe no modifica pruebas, mínimos ni política.

## Pendientes fuera de este run

- Commit de integración final y solicitud al orquestador: acciones del padre, no requisitos de aceptación de este run.
