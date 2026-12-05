# Ceremonia proporcional al riesgo

Estado: acordado con el usuario el 2026-12-03; implementado en parte, ver "Estado de implementación".
El «Estado técnico de partida» describe el código del commit `e8323da`; sus referencias `archivo:línea` se
actualizaron el 2026-12-05 para localizar cada pieza en el código vigente (lo que ya cambió se indica entre corchetes).

## Problema

Hoy todo cambio paga la misma ceremonia (contrato, ejecutor en frío, checks, a veces judge) sin importar su riesgo.
Tablero global del 2026-11-19 al 2026-12-03 (`phantom board --since 2026-11-19`):

- 337 de 1125 tareas terminaron fallidas o bloqueadas.
- 20.7M tokens se gastaron en objetivos que nunca se lograron.
- La verificación tarda 11.3 s de mediana; el agente, 61.2 s por ronda; los hijos de una card, 460 s.
- Tokens en runs bloqueados por causa: budget 9M, work 6.8M, judge 3.3M, provider 2.1M, contract 286k.

Síntomas reportados por el usuario: tareas sencillas y de UI infladas a 8-9 minutos, tests frágiles atados a texto,
suites que se alargan a 30-70 minutos, cards grandes bloqueadas por tests, hijos sin feedback en vivo y procesos
(Docker, servidores) que quedan huérfanos.

## Comportamientos esperados

El flujo sigue la perspectiva de un developer que recibe un ticket.

### C1. Seis pasos

1. Pedido. El texto del pedido no define la tarea: "cambiar un copy" puede ser trivial o tocar diez cosas.
2. Análisis de impacto.
3. Clasificación de modo y riesgo, con el porqué.
4. Ejecución según el riesgo.
5. Juicio de calidad (riesgo medio y alto).
6. Registro.

### C2. Análisis de impacto

- El agente escanea inline. Si en pocos pasos no resuelve la incertidumbre, delega una investigación.
- La investigación delegada devuelve una síntesis con los archivos clave, no un volcado.
- Preguntas que responde: ¿el cambio está aislado?, ¿toca un flujo sensible?, ¿mueve parámetros o contratos compartidos?
- No se estima tiempo.

### C3. La documentación es entrada del análisis

- Antes de clasificar se pregunta: ¿hay documentación de esta zona? Si la hay, se lee.
- La documentación aporta qué es sensible, dónde están las fronteras entre servicios y cómo se prueba cada parte.
- Sin documentación se clasifica más conservador y el registro lo anota.
- Si la documentación contradice al código, gana el código y se reporta la discrepancia.
- El registro anota qué documentación se usó.

### C4. Tres modos de trabajo

| Modo | Ejemplo | Cómo corre |
|---|---|---|
| Investigación | análisis de seguridad, "¿está todo componentizado?" | solo lectura, sin tests; entrega una síntesis |
| Exploración | UI sin diseño definido, iterar hasta que guste | edición inline con el usuario y feedback rápido; sin tests ni judge por iteración |
| Cambio definido | refactor con motivo, bug, feature especificada | flujo de riesgo completo |

En exploración la ceremonia se paga una vez, al cerrar: se clasifica el riesgo del diff resultante y se aplica lo que
toque. Los tests se escriben sobre lo que quedó, no sobre cada intento.

### C5. Tres niveles de riesgo

| Riesgo | Ejemplo | Qué se pide |
|---|---|---|
| Bajo | copy, estilo, ajuste aislado | edición inline, checks existentes baratos, sin tests nuevos; en UI verifica el usuario y el registro lo dice |
| Medio | lógica con comportamiento testeable | TDD completo (test que falla, código, refactor) y judge acotado |
| Alto | núcleo, datos, flujos sensibles | TDD completo y judge |

- El agente propone el riesgo con sus razones.
- El harness impone solo el piso: lo que toca `judgeRequired` es siempre alto.

### C6. Juicio de calidad

- En riesgo medio y alto un judge evalúa el entregable y también los tests.
- En riesgo medio el judge se acota a calidad de tests y del entregable.

### C7. Calidad de los tests

- Se prueba comportamiento, no texto ni estructura. Un test atado a un copy es un defecto.
- El paso de refactor del TDD incluye optimizar los tests.
- El judge rechaza tests frágiles.

### C8. Tope de verificación

- Los tests que corre una tarea salen del análisis de impacto: los del componente si está aislado, los de todos los
  componentes afectados si el comportamiento los cruza.
- La suite completa corre periódicamente sobre `main` y avisa; no bloquea tareas ni integración.

### C9. Registro siempre

- Todo cambio deja una tarjeta mínima atada al ledger: modo, riesgo y porqué, documentación usada, archivos tocados,
  pruebas corridas, tokens gastados y resultado.
- En riesgo bajo el registro se genera después del cambio para no frenarlo.

### C10. Gobernanza que guía

- Un bloqueo dice la causa y el siguiente paso concreto (comando incluido).

### C11. Lo que se conserva

- Presupuesto por tarea y delegación de subtareas.
- Delegar requiere una razón; trabajar inline es el default.

### Relacionados (mismo dolor, otro frente)

- C12. El orquestador ve en vivo qué hace un hijo y se entera si se atoró o entró en bucle, sin preguntar.
- C13. Lo que un agente levanta (contenedores, servidores) se limpia al terminar.

## Estado técnico de partida

- **Carriles.** El contrato admite `inspect`, `direct`, `coordinated` y `live` (`src/contract.mjs:55`). Rechaza
  cualquier campo desconocido (`src/contract.mjs:52-53`), así que no hay dónde guardar riesgo, razones ni documentación.
  [Hoy existe `classification`: `src/contract.mjs:33-48`.]
- **Clasificación.** `phantom lane` decide solo por ruta: `live` si todos los archivos caen en `live.paths`, si no
  `direct` (`src/policy.mjs:90-95`). `phantom route` ya tiene un planificador que devuelve `lane`, `rationale`,
  `complexity` y `judge` (`src/routing.mjs:26-58`), sin riesgo ni modo.
- **Carril live.** Registra un cambio ya hecho contra `HEAD`, corre `live.checks` y cierra sin llamar al modelo
  (`src/live.mjs:33-115`). Solo admite archivos dentro de `live.paths`. [Hoy también riesgo bajo con `live.lowRisk`
  y cierre de exploración con judge: `src/live.mjs:40-52`.]
- **Checks obligatorios.** Un `direct` sin checks se rechaza (`src/contract.mjs:86`). La skill `card.prepare` no exige
  tests: pide decidirlos "de forma proporcional al riesgo", sin rúbrica (`toolkit/phantom-card.md`).
- **TDD.** Existe como `minNewPassedTests`, que cuenta tests nuevos que pasan (`src/checks.mjs:259-270`). Mide cantidad,
  no calidad, y no hay fase de refactor.
- **Judge.** Corre si el contrato lo declara o si el alcance toca `judgeRequired`. Recibe objetivo, requisitos, parche y
  un resumen de checks sin su salida (`src/judge.mjs:50`). Su prompt no habla de calidad de tests [hoy sí: ítem `tests`,
  `src/judge.mjs:9-16`]. Un veredicto negativo bloquea el run sin ronda de reparación [hoy hay reparación tras rechazo:
  `src/runtime.mjs:422-425`]; las reparaciones reaccionan a checks fallidos (`src/runtime.mjs:454`).
- **Selección de tests.** No existe: cada check corre su `argv` tal cual (`src/checks.mjs:272`). Una card corre el
  conjunto completo del padre tres veces (`src/coordination.mjs:204`, `:284`, `:336`), además de los checks de cada
  hijo. [Hoy `affected: true` y reutilización de la verificación del conjunto: `src/coordination.mjs:331-336`.]
- **Registro.** Cada run genera un registro en el ledger. Un run `live` aparece con cero llamadas y sin dato de tokens;
  ni el ledger ni el tablero lo distinguen como categoría.
- **Bloqueos.** `classifyBlock` asigna una causa (`src/board.mjs:25-42`), pero el mensaje casi nunca nombra el comando
  siguiente. La excepción es recuperación, que devuelve `next` (`src/recovery.mjs:96-99`).
- **Documentación.** Hay índice y búsqueda con citas y hash de vigencia (`phantom search`, `phantom source`). El
  planificador no tiene un paso de documentación.
- **Feedback de hijos.** Existe un flujo push (`events/stream`, evento `phantom.task.activity`), pero su lista cerrada
  excluye los eventos por herramienta y por petición al modelo (`src/task-events.mjs:49-57`). No hay `events --follow`
  en la CLI, ni timeout por inactividad, ni detección de llamadas repetidas. [Hoy sí: `run.progress`,
  `run.loop_suspected` y `run.idle` en `src/gate.mjs:40` y `:121`; `events --follow` en `bin/phantom.mjs:57`.]
- **Procesos.** El rastreador mata por grupo de procesos lo que lanzan motores y checks. No cubre contenedores (corren
  bajo `dockerd`) ni procesos que se separan del grupo (`RECOVERY.md`). En este repo no hay ciclo de vida de servicios
  compose; `env up` y `x-phantom` viven en phantom-workspace.

## Empate

| Comportamiento | Hoy | Cambio propuesto | Archivos |
|---|---|---|---|
| C4, C5, C9 clasificación y registro | sin campo | campo `classification` en el contrato: `mode`, `risk`, `reasons`, `docs`; el lint rechaza un riesgo menor que alto si el alcance toca `judgeRequired`; ledger y tablero agrupan por modo y riesgo | `src/contract.mjs`, `src/store.mjs`, `src/ledger.mjs`, `src/board.mjs` |
| C5 riesgo bajo sin ceremonia | `live` solo por ruta | `phantom live` admite cambios declarados de riesgo bajo fuera de `live.paths`, nunca sobre `judgeRequired` ni archivos protegidos, con opt-in por proyecto en la política | `src/live.mjs`, `src/policy.mjs`, `bin/phantom.mjs` |
| C4 cierre de exploración | no existe | registrar un diff ya hecho como tarea de riesgo medio: corre checks y judge sin ejecutor, como hace `verify` con un artefacto recuperado | `src/live.mjs`, `src/runtime.mjs` |
| C2, C3 análisis con documentación | planificador sin paso de documentación | el planificador busca documentación primero y devuelve `risk`, `reasons` y citas en `docs` | `src/routing.mjs`, `toolkit/phantom-card.md` |
| C6, C7 judge de calidad de tests | rúbrica sin tests; rechazo bloquea | rúbrica de tests en el prompt (comportamiento, no texto); el veredicto negativo alimenta una ronda de reparación; perfil acotado para riesgo medio | `src/judge.mjs`, `src/runtime.mjs` |
| C8 tests afectados | `argv` literal; conjunto del padre tres veces | derivar los archivos de test desde las dependencias del alcance; correr el conjunto completo una vez por card; suite completa periódica sobre `main` | `src/checks.mjs`, `src/coordination.mjs` |
| C10 bloqueos que guían | solo causa | campo `next` en todo cierre bloqueado, derivado de la causa de `classifyBlock` | `src/store.mjs`, `src/board.mjs`, `src/runtime.mjs` |
| C12 feedback en vivo | push sin detalle por herramienta | evento resumido de progreso en la lista permitida, `phantom events --follow` y timeout por inactividad | `src/task-events.mjs`, `src/gate.mjs`, `bin/phantom.mjs` |
| C13 limpieza | grupos de procesos, no contenedores | por investigar en phantom-workspace, donde vive `env up` | fuera de este repo |

`src/contract.mjs`, `src/store.mjs`, `src/policy.mjs`, `src/runtime.mjs`, `src/judge.mjs`, `src/checks.mjs`,
`src/coordination.mjs`, `src/gate.mjs` y `bin/phantom.mjs` están en `judgeRequired`: casi todos estos cambios son de
riesgo alto por la regla propuesta.

## Estado de implementación

Actualizado el 2026-12-03. Implementado en este repo, con tests:

| Comportamiento | Estado | Dónde |
|---|---|---|
| C4, C5, C9 clasificación y registro | hecho | campo `classification` en el contrato; `phantom ledger --by risk\|mode`; sección Clasificación del tablero |
| C5 riesgo bajo sin ceremonia | hecho | `live.lowRisk: true` en la política y `phantom live --risk low --reason T` |
| C4 cierre de exploración | hecho | `phantom live --risk medium\|high --reason T --check JSON --require T --model P/M`: checks y judge, sin ejecutor |
| C6, C7 judge de calidad de tests | hecho en tareas direct | ítem `tests` cuando el parche toca tests; ronda de reparación tras rechazo; un reintento de veredicto inválido |
| C8 tests afectados | hecho | check con `affected: true`; una card reutiliza la verificación del conjunto tras publicar |
| C10 bloqueos que guían | hecho | `task.next` con comandos concretos, también en el evento `task.blocked` |
| C12 feedback en vivo | hecho | eventos `run.progress`, `run.loop_suspected`, `run.idle`; `phantom events ID --follow` |

Pendiente:

- C2, C3: el planificador de `phantom route` no busca documentación ni devuelve riesgo, razones y citas.
- C6, C7 en cards coordinadas y en la adopción live: sin ítem de tests en cards, sin reparación ni reintento de veredicto inválido.
- C8: la suite completa periódica sobre `main` no existe.
- C10: el paso sugerido para bloqueos del judge no se comprobó contra un caso real.
- C13: limpieza de contenedores, fuera de este repo.
- `card.prepare` y la skill `phantom` ya enseñan la clasificación y `--risk` (2026-12-03); faltan las instrucciones de arranque de phantom-workspace.
- Sección «Sin cerrar» en `phantom board` (tareas blocked, ready o recovering de más de un día, por proyecto) para medir los deberes del orquestador sin script. Línea base 2026-12-03: 77 tareas de más de un día (52 blocked, 23 ready, 2 recovering), 0 de 1959 clasificadas por riesgo.

## Orden propuesto

1. Campo `classification` y registro por modo y riesgo. Es la base de todo lo demás.
2. Riesgo bajo por el carril live. Es lo que quita la ceremonia a las tareas sencillas.
3. `next` en los bloqueos.
4. Rúbrica de tests en el judge y reparación tras un veredicto negativo.
5. Tests afectados y conjunto del padre una sola vez.
6. Cierre de exploración.
7. Feedback en vivo de los hijos.
8. Limpieza de contenedores (requiere investigar phantom-workspace).

## Decisiones abiertas

- Si el riesgo bajo fuera de `live.paths` necesita opt-in por proyecto o aplica a todos.
- Si el judge en riesgo medio es obligatorio o lo decide el agente con razones.
- Cómo se derivan los tests afectados en proyectos que no usan `node --test`.

## Referencia

El enfoque toma de Organic Driven Development (gentle-ai, Gentleman Programming) la clasificación por comprensión,
riesgo y retomabilidad, el trabajo inline por defecto y el test-first solo cuando existe un test determinista que
aplica. ODD no define verificación de UI ni limpieza de procesos; esas dos partes son propias de este diseño.
