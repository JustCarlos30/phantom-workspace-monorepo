# Ceremonia proporcional al riesgo

Estado: acordado con el usuario el 2026-12-03; implementado en parte, ver "Estado de implementación".

## Problema

Hasta el 2026-12-03 todo cambio pagaba la misma ceremonia (contrato, ejecutor en frío, checks, a veces judge) sin importar su riesgo.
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

- **Carriles.** El contrato admite `inspect`, `direct`, `coordinated` y `live`, más un campo `classification`
  (`mode`, `risk`, `reasons`, `docs`). `phantom lane` decide por ruta y, con `--risk low` y `live.lowRisk: true`,
  manda a `live` lo que no toca `judgeRequired`. `phantom route` planifica `lane`, `rationale`, `complexity` y
  `judge`, todavía sin riesgo ni documentación.
- **Carril live.** Registra un cambio ya hecho contra `HEAD` sin ejecutor. En riesgo medio o alto corre checks y judge.
- **Judge.** En tareas `direct` añade un ítem `tests` cuando el parche toca tests, abre una ronda de reparación tras
  un rechazo y reintenta una vez un veredicto inválido. En cards coordinadas sigue sin ítem de tests ni reparación.
- **Tests.** Un check con `affected: true` corre solo los tests afectados por el alcance. Una card corre la suite
  completa una vez, en integración, y la verificación final la reutiliza si el contenido publicado coincide. El
  timeout de cada check sube a p95×1,5 de sus duraciones medidas cuando hay muestras suficientes.
- **Bloqueos.** `task.next` y el evento `task.blocked` llevan comandos concretos.
- **Feedback de hijos.** El gate emite `run.progress`, `run.loop_suspected` y `run.idle`; `phantom events ID --follow`
  los muestra. Ver [EVENTS.md](EVENTS.md).
- **Procesos.** Cada motor o check corre bajo un guardián, en su grupo y, con systemd, en un scope propio con topes de
  memoria y CPU. Los procesos llevan la marca `PHANTOM_OWNER` y un barrido termina los huérfanos antes de `run`,
  `verify` y `live`. Los contenedores siguen fuera: corren bajo `dockerd`. Ver [RECOVERY.md](RECOVERY.md).

## Estado de implementación

Actualizado el 2026-12-05. Implementado en este repo, con tests:

| Comportamiento | Estado | Dónde |
|---|---|---|
| C4, C5, C9 clasificación y registro | hecho | campo `classification` en el contrato; `phantom ledger --by risk\|mode`; sección Clasificación del tablero |
| C5 riesgo bajo sin ceremonia | hecho | `live.lowRisk: true` en la política y `phantom live --risk low --reason T` |
| C4 cierre de exploración | hecho | `phantom live --risk medium\|high --reason T --check JSON --require T --model P/M`: checks y judge, sin ejecutor |
| C6, C7 judge de calidad de tests | hecho en tareas direct | ítem `tests` cuando el parche toca tests; ronda de reparación tras rechazo; un reintento de veredicto inválido |
| C8 tests afectados | hecho | check con `affected: true`; una card corre la suite una vez y reutiliza la verificación tras publicar |
| C10 bloqueos que guían | hecho | `task.next` con comandos concretos, también en el evento `task.blocked` |
| C12 feedback en vivo | hecho | eventos `run.progress`, `run.loop_suspected`, `run.idle`; `phantom events ID --follow` |
| C13 limpieza de procesos | hecho, sin contenedores | scopes de systemd, marca `PHANTOM_OWNER`, barrido automático y `phantom processes-sweep` |
| Deberes del orquestador | hecho | sección «Sin cerrar» en `phantom board`: tareas blocked, ready o recovering de más de un día, por proyecto |

Pendiente:

- C2, C3: el planificador de `phantom route` no busca documentación ni devuelve riesgo, razones y citas.
- C6, C7 en cards coordinadas y en la adopción live: sin ítem de tests en cards, sin reparación ni reintento de veredicto inválido.
- C8: la suite completa periódica sobre `main` no existe.
- C10: el paso sugerido para bloqueos del judge no se comprobó contra un caso real.
- C13: limpieza de contenedores; `env up` vive en phantom-workspace.
- `card.prepare` y la skill `phantom` ya enseñan la clasificación y `--risk` (2026-12-03); faltan las instrucciones de arranque de phantom-workspace.

## Historia

El diseño se acordó el 2026-12-03, cuando todo cambio pagaba la misma ceremonia: `live` solo por ruta, judge sin
rúbrica de tests y sin reparación, la suite del padre tres veces por card y sin feedback por herramienta. El orden de
implementación fue: clasificación y registro, riesgo bajo por `live`, `next` en bloqueos, rúbrica de tests y
reparación, tests afectados, cierre de exploración y feedback en vivo. La limpieza de procesos llegó después, con el
ADR 0010 §2. Los archivos tocados
estaban casi todos en `judgeRequired`, así que esos cambios fueron de riesgo alto por la propia regla.

## Decisiones abiertas

Resuelta: el riesgo bajo fuera de `live.paths` exige opt-in por proyecto (`live.lowRisk: true`).


- Si el judge en riesgo medio es obligatorio o lo decide el agente con razones.
- Cómo se derivan los tests afectados en proyectos que no usan `node --test`.

## Referencia

El enfoque toma de Organic Driven Development (gentle-ai, Gentleman Programming) la clasificación por comprensión,
riesgo y retomabilidad, el trabajo inline por defecto y el test-first solo cuando existe un test determinista que
aplica. ODD no define verificación de UI ni limpieza de procesos; esas dos partes son propias de este diseño.
