---
sources: [packages/harness/src/store.mjs, packages/harness/src/sqlite-busy.mjs, packages/harness/src/task-events.mjs, packages/harness/src/toolkit-mcp.mjs, packages/harness/src/process-identity.mjs]
---
# Estado del harness: tareas, corridas y eventos

## Qué es

El harness guarda su estado en un SQLite compartido (`<data>/store.sqlite`) que escriben a la vez la CLI, los controladores de cada corrida y el servidor MCP. Las tareas y corridas son documentos JSON; los eventos son un diario en orden de commit que alimenta la actividad en vivo.

## Diagrama

```mermaid
stateDiagram-v2
  [*] --> ready: create
  ready --> running: begin
  blocked --> running: begin (reintento)
  running --> verifying: phase
  verifying --> running: phase (reparación)
  verifying --> completed: finish
  running --> blocked: finish (falla, causa y next)
  verifying --> blocked: finish
  running --> recovering: claimRecovery (controlador gone/reused)
  recovering --> blocked: finishRecovery (efectos observados)
  ready --> cancelled: cancel
  blocked --> cancelled: cancel
  ready --> expired: expire
  blocked --> expired: expire
  blocked --> superseded: otra tarea --supersedes se completa
  cancelled --> superseded: otra tarea --supersedes se completa
```

## Piezas

| Pieza | Archivo | Qué hace |
| --- | --- | --- |
| `tasks` | `store.mjs` | Un documento por tarea: `contract`, `status`, `reason`, `cause`, `next`, `waiting`, `latestRun`, `project`. |
| `runs` | `store.mjs` | Un documento por intento: `owner` (identidad del proceso controlador), `evidence[]`, `judge`, `tokensSpent`, `childTokens`, `processes`, `result`. |
| `leases` | `store.mjs` | Un intento activo por workspace. Se borra al cerrar o al reconciliar una recuperación. |
| `events` | `store.mjs` | Diario `seq` autoincremental (`task_id`, `run_id`, `type`, `data`); índice `events_task(task_id, seq)`. |
| Reintento ante bloqueo | `sqlite-busy.mjs` | `retryBusy`: reintenta `BEGIN IMMEDIATE` y eventos sueltos ante `SQLITE_BUSY`, con espera creciente. |
| Feed de actividad | `task-events.mjs` | `TaskActivityFeed`: filtra por proyecto, sanea el `data` con lista blanca y entrega por cursor (`events/poll`, `events/stream`). |
| Herramienta `tasks` | `toolkit-mcp.mjs` | `list` (paginada con `limit`/`offset`), `show` (`summary` o `detail: "full"`), `events`, `runtime`. Añade `controller` en tareas vivas. |
| Identidad de proceso | `process-identity.mjs` | `processStatus(owner)`: `alive`, `gone`, `reused`, `foreign`, `unknown`. |

## Flujos

**Crear una tarea**

1. `contract(input)` valida el contrato.
2. `prepareTask` calcula fuera del lock lo que es caro: la política de motores del proyecto y `projectIdentity` (lanza `git`).
3. `BEGIN IMMEDIATE` (con reintento ante bloqueo) → inserta la tarea y el evento `task.created` → `COMMIT`.

**Correr una tarea**

1. `begin` toma el lease del workspace y crea el run con `owner = processIdentity()`; la tarea pasa a `running`.
2. El controlador registra progreso (`run.progress`), procesos, tokens (`chargeTokens`) y evidencia (`verification.recorded`); `phase` alterna `running`/`verifying`.
3. `finish` exige evidencia vigente para `completed` (y veredicto del juez si el contrato lo pide). Para `blocked` clasifica la causa (`classifyBlock`), calcula `next` y, si es un límite del proveedor, `waiting`. Borra el lease y emite `task.<estado>`.

**Leer en vivo**

1. Un lector toma `eventHead()` y luego `eventsAfter(cursor)` (menos de 1 ms con 200 000 eventos).
2. El feed MCP hace lo mismo con un cursor opaco ligado al filtro y al almacén.

## Límites y trampas

- **Varios escritores a la vez.** El handler de espera de SQLite no es justo: con muchos escritores alguno puede agotar `busy_timeout` (5 s). `retryBusy` solo reintenta lo que no llegó a ejecutarse (`BEGIN IMMEDIATE` o una sentencia suelta en autocommit); dentro de una transacción ya se tiene el lock.
- **No hacer trabajo caro dentro de `transaction`.** Antes `create()` lanzaba `git` con el lock tomado (~5 ms por tarea) y provocaba `database is locked`.
- **Controlador muerto = tarea `running` huérfana.** Si el proceso controlador muere (SIGKILL, reinicio), la tarea y su lease quedan así; `sweepOrphans` no lo cambia. Hace falta `phantom recover`, que observa los efectos sin repetir acciones y deja la tarea `blocked`. `tasks` informa `controller` para que una UI lo muestre.
- **Esquema solo aditivo.** `user_version` sigue en 1: otras copias del harness comparten el archivo. Tablas e índices nuevos sí; cambios de columnas no.
- **`readOnly` también espera.** Sin `busy_timeout`, un lector en modo journal DELETE fallaba al instante.
- **`list()` y `board()` leen todo**: crecen linealmente con el número de tareas (~45 ms y ~176 ms con 10 000).

## Cómo verificarlo

- `node --test test/store-concurrency.test.mjs` desde `packages/harness`: reintento, lector `readOnly`, índice, `create()` sin lock durante git, 6 procesos escribiendo sin `database is locked`, y `tasks` con `offset`, `detail` y `controller`.
- Suite completa: `npm test -w phantom-harness`.
