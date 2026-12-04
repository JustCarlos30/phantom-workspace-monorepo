# ADR 0008: Titi organiza

- **Fecha:** 2026-12-04
- **Estado:** Propuesta (alpha), pendiente del sí de Carlos

## Contexto

La prueba de la organizadora del 2026-12-03 (`docs/INVENTARIO.md`, §2) mostró que ya ve casi todo, pero no ordena. Hay cuatro organizadores que se pisan: el orquestador de integración, el chat «Phantom», la Bandeja y Titi. Los avisos salen de eventos sueltos: una sola sesión emitió 31 en 70 minutos. Además, una sesión que espera a su tarea, otra atorada y otra que ya terminó se ven igual, «En reposo». El registro de comandos (ADR 0007) solo sabía si un paso pedía aprobación (`confirm`).

## Decisión

### La cadena de sesiones

Tres niveles. Cada uno responde una pregunta y solo habla con el de arriba.

| Nivel | Quién | Qué hace | Le habla a |
| --- | --- | --- | --- |
| Producto | Titi, la organizadora | Ordena, agrupa, integra y decide qué te llega | Carlos |
| Orquestador | Cada sesión: una rama, una misión | Planea, delega y entrega | Titi |
| Subtarea | Subagentes, tareas y cards con sus hijos, procesos y servicios | Ejecuta | Su orquestador |

- **Sube solo lo que el nivel no puede resolver.** Cada bloqueo dice quién lo resuelve (`BlockerAutonomy`): lo `auto` se queda en la subtarea, lo `orchestrator` llega a su sesión, y solo `ask_user` y `human` llegan a Titi.
- **Baja un encargo, no una orden suelta.** De Titi a la sesión, un encargo; de la sesión a la subtarea, una tarea, un subagente o un proceso.
- **Lo de abajo cuelga de quien lo lanzó.** Los eventos de subagentes, tareas y procesos nunca llegan sueltos: se ve la sesión.
- **Titi es la única organizadora.** Absorbe al chat «Phantom», a la Bandeja y al permiso de integrar. «Orquestador» pasa a ser cada sesión que coordina sus subtareas. El cambio en la app va después de este ADR.

### Avisos

1. **Se avisa de un estado, no de un evento.** Los avisos leen `sessionState(...).notice` y nada más.
2. **Solo interrumpe lo que bloquea a una sesión y únicamente Carlos destraba:** un permiso, una credencial o una pregunta. Son los estados `permission`, `question`, `screen-approval` y `needs-you`, más `failed` cuando el bloqueo es `human`. Cada aviso lleva su acción.
3. **Tres alturas** (`SessionNotice`):
   - `interrupt`: la línea de Phantom, con la cara de Titi.
   - `waits`: «Te esperan», sin interrumpir. Para revisar, Sin avances, En bucle, un fallo con reintento y lo que terminó sin que lo vieras.
   - `digest`: el resumen al volver. Pendiente de cerrar e Integrada.
   - `none`: no sube.
4. **Lo que se resuelve abajo no sube, salvo que caduque.** Un bloqueo `auto` u `orchestrator` o una sesión quieta suben como «Sin avances» al pasar `ESCALATE_MINUTES` (15 min).
5. **Tiempo de asiento** (20 s), **un aviso por sesión** y **nunca de lo que miras**. Son de quien entrega los avisos (`phantom-workspace`), no del modelo.

### Cuatro estados nuevos en `sessionState`

| Estado | `kind` | Tono | Palabra | Cuándo | Sube |
| --- | --- | --- | --- | --- | --- |
| Esperando a su tarea | `awaiting-task` | verde | Esperando a su tarea / a un proceso | Su turno terminó, pero la tarea que delegó (con su `delegation` en el hilo) o un proceso suyo sigue corriendo | No |
| Sin actividad | `idle` | neutro | Sin actividad | Lleva menos de 15 min sin eventos (`stalledMinutes`: alerta `stalled`, `run.idle` o la terminal sin salida) | No. Pasado el tope, «Sin avances» (`waits`) |
| En bucle | `loop` | amarillo | En bucle | El harness sospecha un bucle (`run.loop`, de `run.loop_suspected`) | `waits`, con «Ver» |
| Pendiente de cerrar | `pending-close` | neutro | Pendiente de cerrar | Ya no hace nada y dejó deberes (`chores`): una tarea para revisar, bloqueada o sin correr, o cambios sin registrar | `digest`, con «Cerrar» |

Los datos nuevos de `Session` son `processes`, `chores`, `run.loop` y `blocker.minutes`, y salen de lo que el host y el harness ya exponen. Una sesión que es la propia ejecución del harness (sin `delegation`) sigue en «Verificando» o en la fase que tenga.

### Los niveles de Titi: `autonomy`

`CommandSpec.autonomy` generaliza `confirm`. Son cuatro niveles, de menos a más:

| Nivel | `autonomy` | Qué hace Titi |
| --- | --- | --- |
| Ver | `view` | Lo enseña |
| Sugerir | `suggest` | Lo propone con vista previa (`--dry-run`); aplicarlo pide tu sí |
| Con tu sí | `ask` | Lo prepara y espera tu sí: gasta, corta o destruye |
| Sola | `auto` (por defecto) | Lo hace y lo cuenta en el resumen |

`confirm: true` pasa a ser `autonomy: 'ask'`. `needsApproval(id)` dice si un paso espera tu sí. Los verbos de Titi entran al registro sin superficie (los pinta Phantom como pasos), con la herramienta real en `tool`:

| Comando | Herramienta | Nivel |
| --- | --- | --- |
| `canvas.arrange` | `canvas arrange --zones` | Sugerir |
| `canvas.zone` | `canvas zone` | Sola |
| `canvas.hide` | `canvas hide` / `show` | Sola |
| `comment.resolve` | `canvas reply` / `resolve` | Sola |
| `comment.assign` | `canvas review` | Con tu sí |
| `task.handoff` | `agent handoff`, `phantom create` / `run` | Con tu sí |
| `process.stop`, `session.stop` | `agent stop`, `session.stop` | Con tu sí |
| `branch.clean` | `branches clean` | Sola |
| `branch.integrate` | `agent merge` / `branches integrate` | Con tu sí, siempre por el controlador |
| `session.archive` | `session.archive` | Con tu sí |

Lo que pulsas tú siempre se ejecuta: el nivel solo rige lo que Titi hace por su cuenta.

### Vocabulario

- **Tarea:** en la interfaz, lo que la app llamaba «phantom». Es un agente aparte con una misión y un contrato (`phantom create` + `run`). Una card es una tarea con hijos.
- **Subagente:** lo que vive dentro de la sesión (`Agent`). No se verifica y muere con ella.
- **Encargo:** lo que va a otra terminal (`agent handoff`). Lleva un brief y sigue aunque cierres la sesión que lo mandó.
- **Phantom** sigue siendo el nombre del producto y del harness. **Titi** es la organizadora.
- **Todo visible, no todo delegado:** lo que la sesión hace inline se ve por sus hooks, y lo que delega, por los eventos de la tarea colgados de su sesión.

## Consecuencias

- Los avisos, «Te esperan» y el resumen leen `notice`, nunca un evento. Ninguna superficie vuelve a decidir qué interrumpe.
- `stalledMinutes` por debajo de 15 ya no pinta amarillo: es «Sin actividad».
- Un comando nuevo declara su nivel. Sin él, Titi lo hace sola.
- La story `Examples/Titi organiza` reproduce la prueba: agrupar, comentarios, cerrar lo que sobra, deberes y resumen al volver. `Patterns/Session/SessionNode` añade los cuatro estados.
- Quedan fuera de este repo, en `phantom-workspace`: entregar avisos por `notice` con asiento y sin duplicados, agrupar por sesión (`arrange --by` aún no lo admite), verbos con autoridad sobre lo ajeno y Titi como única organizadora.
